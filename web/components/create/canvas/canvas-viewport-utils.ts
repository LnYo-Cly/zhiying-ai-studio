import type { WorkflowEdge, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { CANVAS_DOT_RADIUS_BASE, CANVAS_GRID_SIZE } from "./canvas-types";

// ---- 千节点性能 L1：视口裁剪几何（纯函数，供 CanvasStage 的 useMemo 调用） ----

/** 视口裁剪的屏幕像素缓冲环：平移/缩放走命令式直写 + 尾随 state 提交（150ms），
 *  缓冲吸收提交间隙的滚动行程，避免快速平移时新露出的区域闪白。 */
export const CULL_BUFFER_SCREEN_PX = 400;

export type WorldViewportRect = { left: number; top: number; right: number; bottom: number };

/** 屏幕视口逆变换到世界坐标 AABB + buffer 环；未测量（宽高 ≤0，SSR/测试）返回 null＝全量渲染。 */
export function worldViewportRect(pan: { x: number; y: number }, zoom: number, viewportSize: { width: number; height: number }): WorldViewportRect | null {
  if (viewportSize.width <= 0 || viewportSize.height <= 0) return null;
  const safeZoom = zoom || 1;
  const buffer = CULL_BUFFER_SCREEN_PX / safeZoom;
  return {
    left: -pan.x / safeZoom - buffer,
    top: -pan.y / safeZoom - buffer,
    right: (viewportSize.width - pan.x) / safeZoom + buffer,
    bottom: (viewportSize.height - pan.y) / safeZoom + buffer,
  };
}

/** 视口内（含拖拽豁免）的节点。 */
export function cullNodes(nodes: WorkflowNode[], rect: WorldViewportRect | null, exemptNodeIds?: Set<WorkflowNodeId>) {
  if (!rect) return nodes;
  return nodes.filter((node) => exemptNodeIds?.has(node.id)
    || (node.box.x + node.box.width >= rect.left && node.box.x <= rect.right && node.box.y + node.box.height >= rect.top && node.box.y <= rect.bottom));
}

/** 视口内的边：端点包围盒（非两端各自——长边横穿视口时保留）相交，或触碰拖拽豁免节点。 */
export function cullEdges(edges: WorkflowEdge[], nodesById: Map<WorkflowNodeId, WorkflowNode>, rect: WorldViewportRect | null, exemptNodeIds?: Set<WorkflowNodeId>) {
  if (!rect) return edges;
  return edges.filter((edge) => {
    if (exemptNodeIds?.has(edge.source.nodeId) || exemptNodeIds?.has(edge.target.nodeId)) return true;
    const source = nodesById.get(edge.source.nodeId);
    const target = nodesById.get(edge.target.nodeId);
    if (!source || !target) return true;
    const left = Math.min(source.box.x, target.box.x);
    const right = Math.max(source.box.x + source.box.width, target.box.x + target.box.width);
    const top = Math.min(source.box.y, target.box.y);
    const bottom = Math.max(source.box.y + source.box.height, target.box.y + target.box.height);
    return right >= rect.left && left <= rect.right && bottom >= rect.top && top <= rect.bottom;
  });
}


export type MiniMapProjection = {
  worldLeft: number;
  worldTop: number;
  worldRight: number;
  worldBottom: number;
  worldWidth: number;
  worldHeight: number;
  viewportLeft: number;
  viewportTop: number;
  viewportRight: number;
  viewportBottom: number;
  maskPath: string;
};

export function projectMiniMap({ nodes, pan, zoom, viewportWidth, viewportHeight, width = 150, height = 110, pad = 80, nodeBounds }: { nodes: WorkflowNode[]; pan: { x: number; y: number }; zoom: number; viewportWidth: number; viewportHeight: number; width?: number; height?: number; pad?: number; nodeBounds?: { left: number; top: number; right: number; bottom: number } | null }): MiniMapProjection {
  const safeZoom = Math.max(zoom, 0.1);
  const viewportWorldWidth = viewportWidth / safeZoom;
  const viewportWorldHeight = viewportHeight / safeZoom;
  const viewportLeft = -pan.x / safeZoom;
  const viewportTop = -pan.y / safeZoom;
  const viewportRight = viewportLeft + viewportWorldWidth;
  const viewportBottom = viewportTop + viewportWorldHeight;
  // nodeBounds 由调用方按 workflow 记忆化传入，避免平移帧每帧 O(n) 重扫。
  const nodeLeft = nodeBounds?.left ?? (nodes.length ? Math.min(...nodes.map((node) => node.box.x)) : viewportLeft);
  const nodeTop = nodeBounds?.top ?? (nodes.length ? Math.min(...nodes.map((node) => node.box.y)) : viewportTop);
  const nodeRight = nodeBounds?.right ?? (nodes.length ? Math.max(...nodes.map((node) => node.box.x + node.box.width)) : viewportRight);
  const nodeBottom = nodeBounds?.bottom ?? (nodes.length ? Math.max(...nodes.map((node) => node.box.y + node.box.height)) : viewportBottom);
  const baseLeft = Math.min(nodeLeft, viewportLeft) - pad;
  const baseTop = Math.min(nodeTop, viewportTop) - pad;
  const baseRight = Math.max(nodeRight, viewportRight) + pad;
  const baseBottom = Math.max(nodeBottom, viewportBottom) + pad;
  const baseWidth = Math.max(1, baseRight - baseLeft);
  const baseHeight = Math.max(1, baseBottom - baseTop);
  const ratio = width / height;
  let worldLeft = baseLeft;
  let worldTop = baseTop;
  let worldRight = baseRight;
  let worldBottom = baseBottom;
  if (baseWidth / baseHeight > ratio) {
    const extendedHeight = baseWidth / ratio;
    const center = (baseTop + baseBottom) / 2;
    worldTop = center - extendedHeight / 2;
    worldBottom = center + extendedHeight / 2;
  } else {
    const extendedWidth = baseHeight * ratio;
    const center = (baseLeft + baseRight) / 2;
    worldLeft = center - extendedWidth / 2;
    worldRight = center + extendedWidth / 2;
  }
  return {
    worldLeft, worldTop, worldRight, worldBottom,
    worldWidth: worldRight - worldLeft,
    worldHeight: worldBottom - worldTop,
    viewportLeft, viewportTop, viewportRight, viewportBottom,
    maskPath: `M ${worldLeft} ${worldTop} L ${worldRight} ${worldTop} L ${worldRight} ${worldBottom} L ${worldLeft} ${worldBottom} Z M ${viewportLeft} ${viewportTop} L ${viewportRight} ${viewportTop} L ${viewportRight} ${viewportBottom} L ${viewportLeft} ${viewportBottom} Z`,
  };
}

/** 渲染后以 ref 重申网格 pattern 属性：滚轮缩放帧直写 pattern/dot（ref 是事实源），
 *  state 提交前的无关重渲染不得用过期 state 覆盖它们。 */
export function applyCanvasPatternAttributes(pattern: SVGPatternElement | null, dot: SVGGraphicsElement | null, pan: { x: number; y: number }, zoom: number) {
  const gridSize = Math.max(CANVAS_GRID_SIZE, CANVAS_GRID_SIZE * zoom);
  if (pattern) {
    pattern.setAttribute("width", String(gridSize));
    pattern.setAttribute("height", String(gridSize));
    pattern.setAttribute("patternTransform", `translate(${pan.x} ${pan.y})`);
  }
  // tagName 分派（jsdom 无 SVGCircleElement/SVGPathElement 接口，instanceof 会抛）。
  if (dot?.tagName === "circle") {
    const radius = CANVAS_DOT_RADIUS_BASE * zoom;
    dot.setAttribute("cx", String(radius));
    dot.setAttribute("cy", String(radius));
    dot.setAttribute("r", String(radius));
  } else if (dot?.tagName === "path") {
    // 网格线：每格画左+上两边，tile 成全网；线宽恒定 1 屏幕 px。
    dot.setAttribute("d", `M ${gridSize} 0 L 0 0 0 ${gridSize}`);
    dot.setAttribute("stroke-width", "1");
  }
}

// 框选矩形（viewport 局部坐标）；无草稿时为 null。
export function marqueeRectFor(viewportRef: { current: HTMLDivElement | null }, draft: { startClientX: number; startClientY: number; currentClientX: number; currentClientY: number } | null) {
  if (!draft) return null;
  const viewport = viewportRef.current;
  if (!viewport) return null;
  const rect = viewport.getBoundingClientRect();
  return {
    left: Math.min(draft.startClientX, draft.currentClientX) - rect.left,
    top: Math.min(draft.startClientY, draft.currentClientY) - rect.top,
    width: Math.abs(draft.currentClientX - draft.startClientX),
    height: Math.abs(draft.currentClientY - draft.startClientY),
  };
}

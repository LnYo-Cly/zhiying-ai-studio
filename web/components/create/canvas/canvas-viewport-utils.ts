import type { WorkflowNode } from "@/lib/zhiying/workflow-model";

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

export function projectMiniMap({ nodes, pan, zoom, viewportWidth, viewportHeight, width = 150, height = 110, pad = 80 }: { nodes: WorkflowNode[]; pan: { x: number; y: number }; zoom: number; viewportWidth: number; viewportHeight: number; width?: number; height?: number; pad?: number }): MiniMapProjection {
  const safeZoom = Math.max(zoom, 0.1);
  const viewportWorldWidth = viewportWidth / safeZoom;
  const viewportWorldHeight = viewportHeight / safeZoom;
  const viewportLeft = -pan.x / safeZoom;
  const viewportTop = -pan.y / safeZoom;
  const viewportRight = viewportLeft + viewportWorldWidth;
  const viewportBottom = viewportTop + viewportWorldHeight;
  const nodeLeft = nodes.length ? Math.min(...nodes.map((node) => node.box.x)) : viewportLeft;
  const nodeTop = nodes.length ? Math.min(...nodes.map((node) => node.box.y)) : viewportTop;
  const nodeRight = nodes.length ? Math.max(...nodes.map((node) => node.box.x + node.box.width)) : viewportRight;
  const nodeBottom = nodes.length ? Math.max(...nodes.map((node) => node.box.y + node.box.height)) : viewportBottom;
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

// 框选矩形（viewport 局部坐标）；未过拖动阈值或无草稿时为 null。
export function marqueeRectFor(viewportRef: { current: HTMLDivElement | null }, draft: { startClientX: number; startClientY: number; currentClientX: number; currentClientY: number } | null) {
  if (!draft) return null;
  const viewport = viewportRef.current;
  if (!viewport) return null;
  if (Math.abs(draft.currentClientX - draft.startClientX) < 3 && Math.abs(draft.currentClientY - draft.startClientY) < 3) return null;
  const rect = viewport.getBoundingClientRect();
  return {
    left: Math.min(draft.startClientX, draft.currentClientX) - rect.left,
    top: Math.min(draft.startClientY, draft.currentClientY) - rect.top,
    width: Math.abs(draft.currentClientX - draft.startClientX),
    height: Math.abs(draft.currentClientY - draft.startClientY),
  };
}

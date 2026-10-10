import type { MouseEvent } from "react";
import {
  getTextContentPlainText,
  getWorkflowNodeTemplate,
  nodeAcceptsInput,
  nodeProducesOutput,
  type AnyWorkflowNodeKind,
  type NodeGroup,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
  type WorkflowNodeKind,
  type WorkflowPortSide,
  type WorkflowPoint,
} from "@/lib/zhiying/workflow-model";

// 单一实现收敛在 workflow-graph（visible + kind 白名单）；此处保留 re-export
// 以免画布层各调用点改 import 面。
export { isRenderableNode } from "@/lib/zhiying/workflow-model";

/**
 * 端口显示由节点能力注册表派生：无接受面无输入端口，无产出无输出端口；
 * 退役/未知 kind 双侧都不出现（「已停用」卡无端口）。
 */
export function nodeHasPort(kind: AnyWorkflowNodeKind, side: WorkflowPortSide): boolean {
  return side === "input" ? nodeAcceptsInput(kind) : nodeProducesOutput(kind);
}

export function isInteractiveElement(target: EventTarget) {
  return target instanceof HTMLElement && Boolean(target.closest("button,a,input,textarea,select,[contenteditable=true],[data-rich-text-input],[data-node-local-composer],[data-menu]"));
}

export function isBlankCanvasEvent(event: MouseEvent<HTMLElement>) {
  const target = event.target;
  return target instanceof HTMLElement && !target.closest("[data-node-card],[data-menu],[data-node-local-composer],button,a,input,textarea,select,[contenteditable=true],[data-rich-text-input]");
}

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

export function moveWorkflowNode(workflow: WorkflowDocument, nodeId: WorkflowNodeId, position: WorkflowPoint): WorkflowDocument {
  return {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: workflow.nodes.map((node) =>
      node.id === nodeId
        ? {
            ...node,
            box: {
              ...node.box,
              x: position.x,
              y: position.y,
            },
          }
        : node
    ),
  };
}

export function resizeWorkflowNode(workflow: WorkflowDocument, nodeId: WorkflowNodeId, size: { width: number; height: number }): WorkflowDocument {
  return {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: workflow.nodes.map((node) => node.id === nodeId ? { ...node, box: { ...node.box, ...size } } : node),
  };
}

export function getSpawnPosition(
  kind: WorkflowNodeKind,
  anchorNode: WorkflowNode | undefined,
  workflow: WorkflowDocument,
  origin?: WorkflowPoint | null
): WorkflowPoint {
  const template = getWorkflowNodeTemplate(kind);
  // 新 kind 未逐一钉死默认落点：缺省回退到文本位（与缺 template 的兜底一致）。
  const fallback: Partial<Record<WorkflowNodeKind, WorkflowPoint>> = {
    character: { x: 168, y: 184 },
    scene: { x: 448, y: 128 },
    image: { x: 448, y: 440 },
    director: { x: 704, y: 408 },
    script: { x: 736, y: 272 },
    video: { x: 1262, y: 156 },
    text: { x: 80, y: 320 },
    audio: { x: 1044, y: 520 },
    "smart-clip": { x: 1262, y: 360 },
  };

  // An explicit release/menu coordinate wins over the anchor layout. The
  // quick-connect gesture is anchored by the pointer, not by the source node.
  if (origin && template) {
    return {
      x: Math.round(origin.x),
      y: Math.round(origin.y),
    };
  }

  if (!anchorNode) {
    return fallback[kind] ?? { x: 80, y: 320 };
  }

  if (!template) {
    return fallback[kind] ?? { x: 80, y: 320 };
  }

  const offsetX = anchorNode.box.x + anchorNode.box.width + 120;
  const offsetY = anchorNode.box.y + 24;
  return {
    x: Math.round(offsetX),
    y: Math.round(offsetY),
  };
}

export function getPortPoint(node: WorkflowNode, side: WorkflowPortSide): WorkflowPoint {
  return {
    x: side === "output" ? node.box.x + node.box.width : node.box.x,
    y: node.box.y + node.box.height / 2,
  };
}

export function buildCurve(source: WorkflowPoint, target: WorkflowPoint) {
  // 端口朝向固定向外：出端口朝 +x、入端口朝 -x。目标在源左侧时曲线先外推
  // 再回旋（BeefTV 同款），而不是反向穿进源节点包围盒。
  const distance = Math.max(110, Math.abs(target.x - source.x) * 0.48);
  const curve = Math.min(distance, 240);
  return `M ${source.x} ${source.y} C ${source.x + curve} ${source.y}, ${target.x - curve} ${target.y}, ${target.x} ${target.y}`;
}

/** 拖线/快连预览：固定端是端口、自由端是指针。输入口起草时交换端点顺序，
 *  保证曲线始终从入端口向 -x 外出线，不穿节点自身。 */
export function buildPreviewCurve(port: WorkflowPoint, point: WorkflowPoint, side: WorkflowPortSide) {
  return side === "output" ? buildCurve(port, point) : buildCurve(point, port);
}


/** 框选命中：与选框世界矩形相交（含包含）的可见节点 id。 */
export function marqueeHitNodes(nodes: Array<{ id: string; box: { x: number; y: number; width: number; height: number } }>, rect: { x: number; y: number; width: number; height: number }): string[] {
  const left = Math.min(rect.x, rect.x + rect.width);
  const right = Math.max(rect.x, rect.x + rect.width);
  const top = Math.min(rect.y, rect.y + rect.height);
  const bottom = Math.max(rect.y, rect.y + rect.height);
  return nodes.filter((node) => {
    const nx = node.box.x;
    const ny = node.box.y;
    const nr = node.box.x + node.box.width;
    const nb = node.box.y + node.box.height;
    return nr >= left && nx <= right && nb >= top && ny <= bottom;
  }).map((node) => node.id);
}

/** 拖拽帧 DOM 直写的节点卡查找：限定 scope 内按 data-node-id 取卡片元素。 */
export function findNodeCard(scope: ParentNode, nodeId: WorkflowNodeId) {
  return Array.from(scope.querySelectorAll<HTMLElement>("[data-node-card]")).find((element) => element.dataset.nodeId === nodeId);
}

/** Composer 锚点是 node.box 定位的世界层兄弟节点（非卡片子树）：拖拽帧对它写同一
 *  delta 的 transform 才能跟手；React 只拥有其 left/top，transform 须手动清。 */
export function writeComposerAnchorOffset(scope: ParentNode, movedIds: ReadonlySet<WorkflowNodeId>, delta: WorkflowPoint) {
  for (const element of Array.from(scope.querySelectorAll<HTMLElement>("[data-composer-anchor]"))) {
    const anchorNodeId = element.dataset.anchorNodeId as WorkflowNodeId | undefined;
    element.style.transform = anchorNodeId && movedIds.has(anchorNodeId)
      ? `translate3d(${delta.x}px, ${delta.y}px, 0)`
      : "";
  }
}

/** 松手/取消时清掉拖拽写入的锚点 transform（React 重渲 left/top 后叠加会双重偏移）。 */
export function clearComposerAnchorOffsets(scope: ParentNode) {
  for (const element of Array.from(scope.querySelectorAll<HTMLElement>("[data-composer-anchor]"))) {
    element.style.transform = "";
  }
}

/**
 * 整组平移预览：组框由成员包围盒派生（不在 workflow 里存坐标），成员卡片 DOM 直写期间
 * 组框也要跟着动——全部成员都在被拖集合里的组，其 frame 元素直写同一 delta；
 * 其余组的残留 transform 顺带清掉（比如上次拖动中途组归属变了）。
 */
export function writeGroupFrameOffsets(scope: ParentNode, groups: readonly NodeGroup[], movedIds: ReadonlySet<WorkflowNodeId>, delta: WorkflowPoint) {
  if (!groups.length) return;
  for (const element of Array.from(scope.querySelectorAll<HTMLElement>("[data-node-group]"))) {
    const group = groups.find((item) => item.id === element.dataset.nodeGroup);
    const fullyMoved = Boolean(group?.nodeIds.length) && group!.nodeIds.every((id) => movedIds.has(id));
    if (fullyMoved) element.style.transform = `translate3d(${delta.x}px, ${delta.y}px, 0)`;
    else if (element.style.transform) element.style.transform = "";
  }
}

/** 拖动提交/清理时清掉预览期写在组框上的 transform（React 不认识这条直写属性，必须手动清）。 */
export function clearGroupFrameOffsets(scope: ParentNode) {
  for (const element of Array.from(scope.querySelectorAll<HTMLElement>("[data-node-group]"))) {
    if (element.style.transform) element.style.transform = "";
  }
}

/**
 * 节点视觉态（对齐影策五态；优先级 focus > target > selected > related > idle）。
 * focus=Agent/Composer 当前操作对象；target=连线起草悬停目标；
 * selected=选中；related=选中节点的上下游邻居。
 */
export type NodeVisualState = "focus" | "target" | "selected" | "related" | "idle";

export function resolveNodeVisualState(flags: {
  focus: boolean;
  target: boolean;
  selected: boolean;
  related: boolean;
}): NodeVisualState {
  if (flags.focus) return "focus";
  if (flags.target) return "target";
  if (flags.selected) return "selected";
  if (flags.related) return "related";
  return "idle";
}

/** 选中节点的上下游邻居 id（related 态来源；排除选中自身）。 */
export function collectRelatedNodeIds(
  edges: ReadonlyArray<{ source: { nodeId: WorkflowNodeId }; target: { nodeId: WorkflowNodeId } }>,
  selectedIds: ReadonlySet<WorkflowNodeId>,
): Set<WorkflowNodeId> {
  const related = new Set<WorkflowNodeId>();
  if (!selectedIds.size) return related;
  for (const edge of edges) {
    if (selectedIds.has(edge.source.nodeId) && !selectedIds.has(edge.target.nodeId)) {
      related.add(edge.target.nodeId);
    }
    if (selectedIds.has(edge.target.nodeId) && !selectedIds.has(edge.source.nodeId)) {
      related.add(edge.source.nodeId);
    }
  }
  return related;
}

/** 有可展示内容的图片/视频节点（头条工具条与图即卡的共用判定）。 */
export function nodeHasMediaContent(node: WorkflowNode): boolean {
  const c = node.content;
  if (node.kind === "image") return Boolean((c?.kind === "image" && (c.url || c.base64 || c.urls?.length)) || node.preview.assets?.length);
  if (node.kind === "video") return Boolean((c?.kind === "video" && c.videoUrl) || node.preview.assets?.length);
  return false;
}

/** 有非空文本内容的文本节点（头条下载钮的共用判定）。 */
export function nodeHasTextContent(node: WorkflowNode): boolean {
  if (node.kind !== "text") return false;
  return Boolean(getTextContentPlainText(node.content?.kind === "text" ? node.content : undefined).trim());
}

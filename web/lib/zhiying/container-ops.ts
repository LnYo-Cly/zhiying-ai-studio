import { createWorkflowId } from "./workflow-ids";
import { isRenderableNode } from "./workflow-graph";
import type { CanvasRect } from "./node-overlap";
import { applyNodeDataPatch, isFolderNode, readFolderCollapsed } from "./canvas-node-data";
import { duplicateWorkflowNodes } from "@/components/create/canvas/duplicate-workflow-nodes";
import {
  isWorkflowNodeKind,
  type WorkflowBox,
  type WorkflowDocument,
  type WorkflowEdge,
  type WorkflowEdgeId,
  type WorkflowNode,
  type WorkflowNodeId,
  type WorkflowPoint,
} from "./workflow-types";

/**
 * 容器（frame 背板/文件夹）ops——对齐影策 canvas-frame.ts 的语义：
 * - 归属是平面引用：子节点 config.containerId → 容器节点 id（kind === "frame"），
 *   与 NodeGroup 正交（组管多选打组，容器管空间收纳）。
 * - 拖入即归属：任何一次节点位置提交后，被移动节点按其**落点中心**命中最上层容器。
 *   命中检测沿用 node-overlap.ts 的矩形几何（中心点 ∈ 容器包围盒）。
 * - 容器整体移动带走子节点：容器位移时，未随动子节点按同一 delta 平移（递归到嵌套容器）。
 * - 折叠保留展开尺寸：expandedWidth/expandedHeight 存进容器 config，折叠收缩为固定卡、
 *   子节点 visible:false（hiddenByContainer 记录是谁藏了它，嵌套折叠各记各的）；展开恢复。
 * - 复制容器连内容：复用 duplicateWorkflowNodes 克隆通道（新 id + 「副本」 + 引用重映射），
 *   额外覆盖隐藏子节点与成员内部边。
 */

export const CONTAINER_INNER_PADDING = 16;
export const CONTAINER_COLLAPSED_SIZE = { width: 260, height: 140 };

export function isContainerNode(node: WorkflowNode | undefined | null): boolean {
  return node?.kind === "frame";
}

/** 子节点 → 容器 id；config.containerId 是字符串引用（克隆时随 idMap 自动重映射）。 */
export function containerParentId(node: WorkflowNode): WorkflowNodeId | null {
  const parent = node.config.containerId;
  return typeof parent === "string" && parent ? (parent as WorkflowNodeId) : null;
}

export function isContainerCollapsed(node: WorkflowNode): boolean {
  // K11：文件夹折叠态是 content.data.folderCollapsed；普通背板沿用 config.collapsed。
  if (isFolderNode(node)) return readFolderCollapsed(node) || node.config.collapsed === true;
  return node.config.collapsed === true;
}

/** hiddenByContainer 记录折叠时把该节点藏起来的容器 id（嵌套折叠各记各的）。 */
function hiddenByContainerId(node: WorkflowNode): WorkflowNodeId | null {
  const marker = node.config.hiddenByContainer;
  return typeof marker === "string" && marker ? (marker as WorkflowNodeId) : null;
}

export function containerChildIds(nodes: readonly WorkflowNode[], containerId: WorkflowNodeId): WorkflowNodeId[] {
  return nodes.filter((node) => containerParentId(node) === containerId).map((node) => node.id);
}

/** 直接子节点 + 嵌套容器后代（BFS，防环）。 */
export function containerDescendantIds(nodes: readonly WorkflowNode[], containerId: WorkflowNodeId): WorkflowNodeId[] {
  const seen = new Set<WorkflowNodeId>();
  const queue = containerChildIds(nodes, containerId);
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = nodes.find((item) => item.id === id);
    if (node && isContainerNode(node)) queue.push(...containerChildIds(nodes, id));
  }
  return [...seen];
}

/** 拖动/复制集合扩容：集合里每个容器的全部后代一并加入（保持原顺序，后代追加）。 */
export function expandWithContainerDescendants(
  nodes: readonly WorkflowNode[],
  ids: readonly WorkflowNodeId[],
): WorkflowNodeId[] {
  const expanded = new Set(ids);
  for (const id of ids) {
    const node = nodes.find((item) => item.id === id);
    if (!node || !isContainerNode(node)) continue;
    for (const descendantId of containerDescendantIds(nodes, id)) expanded.add(descendantId);
  }
  return [...expanded];
}

/** 命中检测：point ∈ 容器包围盒（node-overlap.ts 的矩形几何同族）；渲染序最上优先。 */
export function containerDropTarget(
  nodes: readonly WorkflowNode[],
  point: WorkflowPoint,
  excludeIds?: ReadonlySet<WorkflowNodeId>,
): WorkflowNodeId | null {
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    const candidate = nodes[index]!;
    if (!isContainerNode(candidate) || !isRenderableNode(candidate)) continue;
    if (excludeIds?.has(candidate.id)) continue;
    const box: CanvasRect = candidate.box;
    if (point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height) {
      return candidate.id;
    }
  }
  return null;
}

function nodeCenter(node: WorkflowNode): WorkflowPoint {
  return { x: node.box.x + node.box.width / 2, y: node.box.y + node.box.height / 2 };
}

function unionBounds(boxes: readonly WorkflowBox[]): WorkflowBox | null {
  if (!boxes.length) return null;
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * 容器外扩只动右/下缘：x/y 一旦被对账位移（box.x/y 变化 → 视为移动），
 * 外扩产生的位移会误触发「容器随动」把子节点再拖一遍。左/上缘超出不追——
 * 只长不缩且位置恒稳，对账幂等。
 */
function growBoxToFit(box: WorkflowBox, union: WorkflowBox, padding: number): WorkflowBox {
  const right = Math.max(box.x + box.width, union.x + union.width + padding);
  const bottom = Math.max(box.y + box.height, union.y + union.height + padding);
  return { x: box.x, y: box.y, width: right - box.x, height: bottom - box.y };
}

function withoutConfigKey(config: WorkflowNode["config"], key: string): WorkflowNode["config"] {
  const next = { ...config };
  delete next[key];
  return next;
}

/**
 * 折叠/展开。折叠：展开尺寸入 config，容器收缩为固定卡，可见后代全部隐藏并打上
 * hiddenByContainer 标记（已有标记的嵌套隐藏节点保留原标记——各归各的容器恢复）。
 * 展开：恢复保存尺寸并按当前子节点并集外扩兜底，解开本容器标记的隐藏。
 */
export function setContainerCollapsed(
  workflow: WorkflowDocument,
  containerId: WorkflowNodeId,
  collapsed: boolean,
): WorkflowDocument {
  const container = workflow.nodes.find((node) => node.id === containerId);
  if (!container || !isContainerNode(container) || isContainerCollapsed(container) === collapsed) return workflow;
  const folder = isFolderNode(container);
  const descendantIds = new Set(containerDescendantIds(workflow.nodes, containerId));

  if (collapsed) {
    const nodes = workflow.nodes.map((node) => {
      if (node.id === containerId) {
        return {
          ...node,
          box: { ...node.box, width: CONTAINER_COLLAPSED_SIZE.width, height: CONTAINER_COLLAPSED_SIZE.height },
          config: {
            ...node.config,
            ...(folder ? {} : { collapsed: true }),
            expandedWidth: node.box.width,
            expandedHeight: node.box.height,
          },
        };
      }
      if (descendantIds.has(node.id) && node.visible !== false && !hiddenByContainerId(node)) {
        return { ...node, visible: false, config: { ...node.config, hiddenByContainer: containerId } };
      }
      return node;
    });
    const next = { ...workflow, updatedAt: new Date().toISOString(), nodes };
    return folder ? applyNodeDataPatch(next, containerId, { folderCollapsed: true }) : next;
  }

  const childrenUnion = unionBounds([...descendantIds].map((id) => workflow.nodes.find((node) => node.id === id)?.box).filter((box): box is WorkflowBox => Boolean(box)));
  const savedWidth = typeof container.config.expandedWidth === "number" ? container.config.expandedWidth : container.box.width;
  const savedHeight = typeof container.config.expandedHeight === "number" ? container.config.expandedHeight : container.box.height;
  let box = { ...container.box, width: savedWidth, height: savedHeight };
  if (childrenUnion) box = growBoxToFit(box, childrenUnion, CONTAINER_INNER_PADDING);
  const nodes = workflow.nodes.map((node) => {
    if (node.id === containerId) {
      const { collapsed: _c, expandedWidth: _w, expandedHeight: _h, ...rest } = node.config;
      return { ...node, box, config: rest };
    }
    if (hiddenByContainerId(node) === containerId) {
      return { ...node, visible: true, config: withoutConfigKey(node.config, "hiddenByContainer") };
    }
    return node;
  });
  const next = { ...workflow, updatedAt: new Date().toISOString(), nodes };
  return folder ? applyNodeDataPatch(next, containerId, { folderCollapsed: false }) : next;
}

/**
 * 任意一次工作流变更后的容器状态对账（单一收口——单拖/多拖/对齐/微移/批量布局
 * 走同一套规则，不依赖具体手势路径）：
 * 1) 失效引用清理：containerId/hiddenByContainer 指向已删除或非容器的节点 → 解除并恢复可见。
 * 2) 容器位移随动：被移动容器带出未随动的全部后代（含隐藏子节点）。
 * 3) 归属按落点重算：仅本次被移动的可见节点——中心点命中最上层容器则归属之（排除自身与
 *    后代防环）；命中折叠容器即隐藏，离开即解除。
 * 4) 展开容器只长不缩：子节点并集溢出容器盒时外扩到 padding 内衬。
 * 幂等：对账产物再次过账返回原引用；调用方用 prev/next 两帧对比驱动。
 */
export function reconcileContainerState(prev: WorkflowDocument, next: WorkflowDocument): WorkflowDocument {
  if (prev === next) return next;
  const prevById = new Map(prev.nodes.map((node) => [node.id, node] as const));
  const nextById = new Map(next.nodes.map((node) => [node.id, node] as const));

  const movedIds = new Set<WorkflowNodeId>();
  for (const node of next.nodes) {
    const before = prevById.get(node.id);
    if (before && (before.box.x !== node.box.x || before.box.y !== node.box.y)) movedIds.add(node.id);
  }

  // 工作视图：节点按 id 就地改（patch），各步读到的都是最新几何/归属。
  const workNodes = next.nodes.map((node) => node);
  const indexById = new Map(workNodes.map((node, index) => [node.id, index] as const));
  const patch = (node: WorkflowNode) => { workNodes[indexById.get(node.id)!] = node; };
  const resolved = (id: WorkflowNodeId) => {
    const index = indexById.get(id);
    return index === undefined ? undefined : workNodes[index];
  };
  let touched = false;

  // 1) 失效引用清理
  for (const node of next.nodes) {
    let draft = node;
    const parent = containerParentId(draft);
    if (parent && !isContainerNode(nextById.get(parent))) {
      draft = { ...draft, config: withoutConfigKey(draft.config, "containerId") };
    }
    const marker = hiddenByContainerId(draft);
    if (marker && (marker !== containerParentId(draft) || !isContainerNode(nextById.get(marker)))) {
      draft = { ...draft, visible: true, config: withoutConfigKey(draft.config, "hiddenByContainer") };
    }
    if (draft !== node) { patch(draft); touched = true; }
  }

  // 2) 容器位移随动（只抬未在本次提交里移动的后代；递归含嵌套容器）
  for (const id of movedIds) {
    const node = resolved(id);
    const before = prevById.get(id);
    if (!node || !before || !isContainerNode(node)) continue;
    const delta = { x: node.box.x - before.box.x, y: node.box.y - before.box.y };
    if (!delta.x && !delta.y) continue;
    for (const descendantId of containerDescendantIds(workNodes, id)) {
      if (movedIds.has(descendantId)) continue;
      const child = resolved(descendantId);
      if (!child) continue;
      patch({ ...child, box: { ...child.box, x: child.box.x + delta.x, y: child.box.y + delta.y } });
      touched = true;
    }
  }

  // 3) 归属重算：本帧被移动且可渲染的节点按落点中心命中容器
  for (const id of movedIds) {
    const node = resolved(id);
    if (!node || !isRenderableNode(node)) continue;
    const exclude = new Set<WorkflowNodeId>([id]);
    if (isContainerNode(node)) for (const descendantId of containerDescendantIds(workNodes, id)) exclude.add(descendantId);
    const target = containerDropTarget(workNodes, nodeCenter(node), exclude);
    const current = containerParentId(node);
    if (target === current) continue;
    let draft = target
      ? { ...node, config: { ...node.config, containerId: target } }
      : { ...node, config: withoutConfigKey(node.config, "containerId") };
    const targetNode = target ? resolved(target) : undefined;
    if (target && targetNode && isContainerCollapsed(targetNode) && !hiddenByContainerId(draft)) {
      draft = { ...draft, visible: false, config: { ...draft.config, hiddenByContainer: target } };
    }
    patch(draft);
    touched = true;
  }

  // 4) 展开容器只长不缩
  for (const node of workNodes) {
    if (!isContainerNode(node) || isContainerCollapsed(node)) continue;
    const union = unionBounds(
      containerChildIds(workNodes, node.id)
        .map((id) => resolved(id)?.box)
        .filter((box): box is WorkflowBox => Boolean(box)),
    );
    if (!union) continue;
    const grown = growBoxToFit(node.box, union, CONTAINER_INNER_PADDING);
    if (grown.x !== node.box.x || grown.y !== node.box.y || grown.width !== node.box.width || grown.height !== node.box.height) {
      patch({ ...node, box: grown });
      touched = true;
    }
  }

  if (!touched) return next;
  return { ...next, updatedAt: new Date().toISOString(), nodes: workNodes };
}

// duplicateWorkflowNodes 的 remapNodeIdRefs 是模块私有：隐藏成员（visible:false）会被
// 克隆通道按可渲染性跳过，只能手动克隆——引用重映射同样按 idMap 走一遍（同族实现）。
function remapNodeIdRefs(value: unknown, idMap: ReadonlyMap<string, WorkflowNodeId>): unknown {
  if (typeof value === "string") return idMap.get(value) ?? value;
  if (Array.isArray(value)) return value.map((item) => remapNodeIdRefs(item, idMap));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, remapNodeIdRefs(item, idMap)]));
  }
  return value;
}

/**
 * 复制（可含容器）：选中集自动带上容器后代，成员内部边（两端都在克隆集内）随新 id 重接。
 * 无容器时直通 duplicateWorkflowNodes（与既有复制语义逐位一致，不复制边）。
 * 隐藏子节点走手动克隆（克隆通道按可渲染性跳过它们），containerId/hiddenByContainer 等
 * 引用经 idMap 重映射——指向克隆集外原件的引用保留。
 */
export function duplicateNodesWithContainers(
  workflow: WorkflowDocument,
  nodeIds: readonly WorkflowNodeId[],
  positionOf: (node: WorkflowNode) => WorkflowPoint,
  options?: { exactPosition?: boolean },
): { workflow: WorkflowDocument; createdIds: WorkflowNodeId[] } {
  const expanded = expandWithContainerDescendants(workflow.nodes, nodeIds);
  if (!expanded.some((id) => isContainerNode(workflow.nodes.find((node) => node.id === id)))) {
    return duplicateWorkflowNodes(workflow, expanded, positionOf, options);
  }

  const nodesById = new Map(workflow.nodes.map((node) => [node.id, node] as const));
  // 克隆通道会跳过不可渲染与退役 kind（continue 不产 createdId）——两边过滤口径
  // 必须逐字一致，否则 createdIds 与 expanded 错位、idMap 配错对。
  const renderable = expanded.filter((id) => {
    const node = nodesById.get(id);
    return node && isRenderableNode(node) && isWorkflowNodeKind(node.kind);
  });
  // 隐藏成员 = 不可渲染但仍是白名单 kind（退役 kind 与克隆通道一致地跳过）。
  const hidden = expanded.filter((id) => {
    const node = nodesById.get(id);
    return node && !isRenderableNode(node) && isWorkflowNodeKind(node.kind);
  });

  const { workflow: withClones, createdIds } = duplicateWorkflowNodes(workflow, renderable, positionOf, options);
  const idMap = new Map<string, WorkflowNodeId>(renderable.map((id, index) => [id, createdIds[index]!]));

  const hiddenClones = hidden.flatMap((id) => {
    const source = nodesById.get(id);
    if (!source) return [];
    const cloneId = createWorkflowId("node") as WorkflowNodeId;
    idMap.set(id, cloneId);
    const position = positionOf(source);
    return [{
      ...structuredClone(source),
      id: cloneId,
      title: `${source.title} 副本`,
      box: { ...source.box, x: position.x, y: position.y },
    } satisfies WorkflowNode];
  });
  // 完整 idMap 就绪后统一走一遍引用重映射：duplicateWorkflowNodes 内部已按它自己的
  // idMap 改过克隆体，这里补的是指向隐藏成员（它不知道的 id）与手动克隆体的引用。
  // 重映射幂等（新 id 不在 idMap 键里），重跑不会破坏已改对的引用。
  const cloneIds = new Set<WorkflowNodeId>([...createdIds, ...hiddenClones.map((node) => node.id)]);
  const remappedNodes = withClones.nodes.map((node) =>
    cloneIds.has(node.id)
      ? {
          ...node,
          config: remapNodeIdRefs(node.config, idMap) as WorkflowNode["config"],
          content: node.content ? (remapNodeIdRefs(node.content, idMap) as WorkflowNode["content"]) : node.content,
        }
      : node,
  );
  const remappedHiddenClones = hiddenClones.map((node) => ({
    ...node,
    config: remapNodeIdRefs(node.config, idMap) as WorkflowNode["config"],
    content: node.content ? (remapNodeIdRefs(node.content, idMap) as WorkflowNode["content"]) : node.content,
  }));

  const internalEdges: WorkflowEdge[] = workflow.edges.flatMap((edge) => {
    const source = idMap.get(edge.source.nodeId);
    const target = idMap.get(edge.target.nodeId);
    if (!source || !target) return [];
    return [{
      ...edge,
      id: createWorkflowId("edge") as WorkflowEdgeId,
      source: { ...edge.source, nodeId: source },
      target: { ...edge.target, nodeId: target },
    }];
  });

  return {
    workflow: {
      ...withClones,
      nodes: [...remappedNodes, ...remappedHiddenClones],
      edges: [...withClones.edges, ...internalEdges],
    },
    createdIds: [...createdIds, ...hiddenClones.map((node) => node.id)],
  };
}

// ---- 事件桥（canvas-pile-actions 同款约定：画布叶 UI 与 workspace 命令层解耦） ----

export const CONTAINER_OP_EVENT = "zhiying:canvas-container-op";

export type ContainerOpDetail = {
  action: "toggle" | "collapse" | "expand" | "duplicate";
  nodeIds: WorkflowNodeId[];
};

export function emitContainerOp(detail: ContainerOpDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ContainerOpDetail>(CONTAINER_OP_EVENT, { detail }));
}

export function attachContainerOpListener(handler: (detail: ContainerOpDetail) => void) {
  if (typeof window === "undefined") return () => {};
  const listener = (event: Event) => handler((event as CustomEvent<ContainerOpDetail>).detail);
  window.addEventListener(CONTAINER_OP_EVENT, listener);
  return () => window.removeEventListener(CONTAINER_OP_EVENT, listener);
}

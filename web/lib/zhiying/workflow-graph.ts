import { workflowNodeTemplateMap } from "./workflow-templates";
import { createWorkflowId } from "./workflow-ids";
import { pruneGroupMemberships } from "./group-ops";
import { countNodeInputs, nodeCapability } from "./node-capability-registry";
import {
  isRetiredNodeKind,
  isWorkflowNodeKind,
  type WorkflowBox,
  type WorkflowDocument,
  type WorkflowEdge,
  type WorkflowEdgeId,
  type WorkflowEdgeKind,
  type WorkflowNode,
  type WorkflowNodeId,
  type WorkflowNodeKind,
  type WorkflowNodeTemplate,
} from "./workflow-types";

/**
 * 渲染边界兜底：visible !== false，且 kind 在白名单或退役表内（退役节点渲染
 * 「已停用」兜底卡）。未过 parseWorkflow 的注入路径（协作 op / agent preview）
 * 若带入未知 kind（旧文档里的 start/end/config/comfyui 等），节点与其连线不进可见集。
 */
export function isRenderableNode(node: WorkflowNode) {
  return node.visible !== false && (isWorkflowNodeKind(node.kind) || isRetiredNodeKind(node.kind));
}

export function getWorkflowNode(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  return workflow.nodes.find((node) => node.id === nodeId);
}

export function getWorkflowEdge(workflow: WorkflowDocument, edgeId: WorkflowEdgeId) {
  return workflow.edges.find((edge) => edge.id === edgeId);
}

export function getWorkflowVisibleNodes(workflow: WorkflowDocument) {
  return workflow.nodes.filter(isRenderableNode);
}

export function getWorkflowVisibleEdges(workflow: WorkflowDocument) {
  const visibleNodeIds = new Set(getWorkflowVisibleNodes(workflow).map((node) => node.id));
  return workflow.edges.filter((edge) => visibleNodeIds.has(edge.source.nodeId) && visibleNodeIds.has(edge.target.nodeId));
}

export function getWorkflowNodeEdges(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  return {
    incoming: workflow.edges.filter((edge) => edge.target.nodeId === nodeId),
    outgoing: workflow.edges.filter((edge) => edge.source.nodeId === nodeId),
  };
}

// 千节点性能 L2：集中索引。getWorkflowNode/getWorkflowNodeEdges 是 O(n) 线性扫，
// 拖拽帧等热路径反复调用时退化为 O(n²)。一次性建 Map 后 O(1) 查，
// 调用方用 useMemo 持索引（workflow 引用变化时重建）。

export function buildNodeIndex(workflow: WorkflowDocument) {
  return new Map<WorkflowNodeId, WorkflowNode>(workflow.nodes.map((node) => [node.id, node] as const));
}

export function buildEdgeIndex(workflow: WorkflowDocument) {
  const index = new Map<WorkflowNodeId, { in: WorkflowEdge[]; out: WorkflowEdge[] }>();
  for (const edge of workflow.edges) {
    const source = index.get(edge.source.nodeId);
    if (source) source.out.push(edge);
    else index.set(edge.source.nodeId, { in: [], out: [edge] });
    const target = index.get(edge.target.nodeId);
    if (target) target.in.push(edge);
    else index.set(edge.target.nodeId, { in: [edge], out: [] });
  }
  return index;
}

export function getTextNodeTitleHighWaterMark(title: string): number {
  let max = 0;
  for (const match of title.match(/\d+/g) ?? []) {
    const value = Number(match);
    if (Number.isSafeInteger(value) && value > max) max = value;
  }
  return max;
}

export function getTextNodeHighWaterMark(workflow: WorkflowDocument): number {
  let max = Number.isSafeInteger(workflow.textNodeSequence) && workflow.textNodeSequence! > 0
    ? workflow.textNodeSequence!
    : 0;
  for (const node of workflow.nodes) {
    if (node.kind === "text") max = Math.max(max, getTextNodeTitleHighWaterMark(node.title));
  }
  return max;
}

export function nextTextNodeTitle(workflow: WorkflowDocument): string {
  return `文本节点${getTextNodeHighWaterMark(workflow) + 1}`;
}

export function connectWorkflowNodes(
  workflow: WorkflowDocument,
  sourceNodeId: WorkflowNodeId,
  targetNodeId: WorkflowNodeId,
  kind?: WorkflowEdgeKind,
) {
  if (sourceNodeId === targetNodeId) return { workflow, edgeId: undefined as WorkflowEdgeId | undefined };

  const source = getWorkflowNode(workflow, sourceNodeId);
  const target = getWorkflowNode(workflow, targetNodeId);
  // 连线只认白名单 kind：退役节点保持可见可删但不可参与新连线（dec_06BF…）。
  if (!source || !target || !isRenderableNode(source) || !isRenderableNode(target)
    || !isWorkflowNodeKind(source.kind) || !isWorkflowNodeKind(target.kind)) {
    return { workflow, edgeId: undefined as WorkflowEdgeId | undefined };
  }
  // 能力注册表（H）：源必须产出目标接受的资源，且目标输入未达上限。
  const sourceCap = nodeCapability(source.kind);
  const targetCap = nodeCapability(target.kind)!;
  if (!sourceCap?.produces || !targetCap.accepts.includes(sourceCap.produces)
    || countNodeInputs(workflow, targetNodeId) >= targetCap.maxInputs) {
    return { workflow, edgeId: undefined as WorkflowEdgeId | undefined };
  }

  const edgeKind = kind ?? inferWorkflowEdgeKind(source.kind, target.kind);
  const existing = workflow.edges.find((edge) =>
    edge.source.nodeId === sourceNodeId && edge.target.nodeId === targetNodeId && edge.kind === edgeKind,
  );
  if (existing) return { workflow, edgeId: existing.id };

  // I 引用语法：序号按资源类型（源 produces）各自从 1 递增、随入边创建顺序；
  // 删边不重排（取现存同类型最大号 +1），与 composer @token 编号一一对应。
  const sourceResource = sourceCap.produces;
  const incoming = workflow.edges.filter((edge) => edge.target.nodeId === targetNodeId);
  const referenceOrdinal = incoming.reduce((max, edge, index) => {
    const edgeSource = workflow.nodes.find((node) => node.id === edge.source.nodeId);
    const sameType = nodeCapability(edgeSource?.kind)?.produces === sourceResource;
    return sameType ? Math.max(max, edge.referenceOrdinal ?? index + 1) : max;
  }, 0) + 1;

  const edge: WorkflowEdge = {
    id: createWorkflowId("edge") as WorkflowEdgeId,
    kind: edgeKind,
    source: { nodeId: sourceNodeId, side: "output" },
    target: { nodeId: targetNodeId, side: "input" },
    label: describeWorkflowEdgeKind(edgeKind),
    note: buildEdgeNote(source.kind, target.kind, edgeKind),
    referenceOrdinal,
  };
  return { workflow: { ...workflow, updatedAt: new Date().toISOString(), edges: [...workflow.edges, edge] }, edgeId: edge.id };
}

export function removeWorkflowNode(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  const next = {
    ...workflow,
    updatedAt: new Date().toISOString(),
    textNodeSequence: getTextNodeHighWaterMark(workflow),
    nodes: workflow.nodes.filter((node) => node.id !== nodeId),
    edges: workflow.edges.filter((edge) => edge.source.nodeId !== nodeId && edge.target.nodeId !== nodeId),
  };
  // 组籍同步：nodeIds 是平面引用，节点删除后清掉失效 id；空组随成员清空移除。
  return pruneGroupMemberships(next, new Set([nodeId]));
}

export function removeWorkflowEdge(workflow: WorkflowDocument, edgeId: WorkflowEdgeId) {
  return { ...workflow, updatedAt: new Date().toISOString(), edges: workflow.edges.filter((edge) => edge.id !== edgeId) };
}

export function getWorkflowNodeTemplate(kind: string) {
  return workflowNodeTemplateMap.get(kind as WorkflowNodeTemplate["kind"]);
}

export function inferWorkflowEdgeKind(sourceKind: WorkflowNodeKind, targetKind: WorkflowNodeKind): WorkflowEdgeKind {
  if (sourceKind === "director") return "reference";
  if (sourceKind === "video") return "result";
  if (targetKind === "script") return "reference";
  return "reference";
}

export function describeWorkflowEdgeKind(kind: WorkflowEdgeKind) {
  switch (kind) {
    case "reference": return "参考";
    case "continuity": return "连续";
    case "compose": return "编排";
    case "result": return "结果";
  }
}

function buildEdgeNote(sourceKind: WorkflowNodeKind, targetKind: WorkflowNodeKind, edgeKind: WorkflowEdgeKind) {
  return `${sourceKind} → ${targetKind} / ${describeWorkflowEdgeKind(edgeKind)}`;
}

export function buildEdge(
  sourceNodeId: WorkflowNodeId,
  targetNodeId: WorkflowNodeId,
  kind: WorkflowEdgeKind,
  label: string,
  note: string,
  edgeId?: WorkflowEdgeId,
  referenceOrdinal?: number,
): WorkflowEdge {
  return {
    id: edgeId ?? (createWorkflowId("edge") as WorkflowEdgeId),
    kind,
    source: { nodeId: sourceNodeId, side: "output" },
    target: { nodeId: targetNodeId, side: "input" },
    label,
    note,
    referenceOrdinal,
  };
}

export function boxesOverlap(left: WorkflowBox, right: WorkflowBox, gap: number) {
  return left.x - gap < right.x + right.width
    && left.x + left.width + gap > right.x
    && left.y - gap < right.y + right.height
    && left.y + left.height + gap > right.y;
}

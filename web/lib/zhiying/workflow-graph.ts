import { workflowNodeTemplateMap, workflowNodeTemplates } from "./workflow-templates";
import { createWorkflowId } from "./workflow-ids";
import { pruneGroupMemberships } from "./group-ops";
import type {
  WorkflowBox,
  WorkflowDocument,
  WorkflowEdge,
  WorkflowEdgeId,
  WorkflowEdgeKind,
  WorkflowNode,
  WorkflowNodeId,
  WorkflowNodeKind,
  WorkflowNodeTemplate,
} from "./workflow-types";

export function isRenderableNode(node: WorkflowNode) {
  return node.visible !== false && node.kind !== "start" && node.kind !== "end";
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

export function getWorkflowSummary(workflow: WorkflowDocument) {
  const visibleNodes = getWorkflowVisibleNodes(workflow);
  return {
    nodes: visibleNodes.length,
    edges: getWorkflowVisibleEdges(workflow).length,
    hiddenAnchors: workflow.nodes.length - visibleNodes.length,
    kinds: workflowNodeTemplates.reduce<Record<string, number>>((accumulator, template) => {
      accumulator[template.kind] = visibleNodes.filter((node) => node.kind === template.kind).length;
      return accumulator;
    }, {}),
  };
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
  if (!source || !target || !isRenderableNode(source) || !isRenderableNode(target)) {
    return { workflow, edgeId: undefined as WorkflowEdgeId | undefined };
  }

  const edgeKind = kind ?? inferWorkflowEdgeKind(source.kind, target.kind);
  const existing = workflow.edges.find((edge) =>
    edge.source.nodeId === sourceNodeId && edge.target.nodeId === targetNodeId && edge.kind === edgeKind,
  );
  if (existing) return { workflow, edgeId: existing.id };

  const incoming = workflow.edges.filter((edge) => edge.target.nodeId === targetNodeId);
  const referenceOrdinal = incoming.reduce((max, edge, index) => Math.max(max, edge.referenceOrdinal ?? index + 1), 0) + 1;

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

export function getWorkflowNodeTemplate(kind: WorkflowNodeTemplate["kind"]) {
  return workflowNodeTemplateMap.get(kind);
}

export function inferWorkflowEdgeKind(sourceKind: WorkflowNodeKind, targetKind: WorkflowNodeKind): WorkflowEdgeKind {
  if (sourceKind === "director") return "reference";
  if (sourceKind === "shot" && targetKind === "video") return "continuity";
  if (sourceKind === "video") return "result";
  if (sourceKind === "script" && targetKind === "shot") return "compose";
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

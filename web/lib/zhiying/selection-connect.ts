import { nodeCapability } from "./node-capability-registry";
import { connectWorkflowNodes, isRenderableNode } from "./workflow-graph";
import { getConnectionBlockReason } from "./node-capability-registry";
import type { WorkflowDocument, WorkflowNode, WorkflowNodeId } from "./workflow-types";

/**
 * 多选批量连接：选区里只有一个目标，其余节点都是源。
 * 目标规则：能按 kind 接受全部源的节点里，取最右侧（x + width 最大）；
 * 同右缘再取更靠上（y 小）、最后按 id 稳定排序。没有任何节点能接受全部源时不猜目标。
 * 边级合法性（自连、重复、maxInputs）仍逐条走 node-capability-registry 的
 * getConnectionBlockReason，非法边跳过并计数，调用方据此提示成功/跳过条数。
 */

export type BatchConnectResult = {
  workflow: WorkflowDocument;
  targetId: WorkflowNodeId | null;
  added: number;
  skipped: number;
};

function acceptsAllSources(target: WorkflowNode, sources: readonly WorkflowNode[]): boolean {
  const targetCap = nodeCapability(target.kind);
  if (!targetCap || targetCap.maxInputs === 0 || !targetCap.accepts.length) return false;
  return sources.every((source) => {
    const sourceCap = nodeCapability(source.kind);
    return Boolean(sourceCap?.produces && targetCap.accepts.includes(sourceCap.produces));
  });
}

export function pickBatchConnectTarget(
  workflow: WorkflowDocument,
  nodeIds: readonly WorkflowNodeId[],
): WorkflowNodeId | null {
  const selected = new Set(nodeIds);
  const candidates = workflow.nodes.filter((node) => selected.has(node.id) && isRenderableNode(node));
  if (candidates.length < 2) return null;
  const eligible = candidates.filter((candidate) => {
    const sources = candidates.filter((node) => node.id !== candidate.id);
    return acceptsAllSources(candidate, sources);
  });
  eligible.sort((left, right) => {
    const rightEdge = (right.box.x + right.box.width) - (left.box.x + left.box.width);
    if (rightEdge) return rightEdge;
    if (left.box.y !== right.box.y) return left.box.y - right.box.y;
    return left.id.localeCompare(right.id);
  });
  return eligible[0]?.id ?? null;
}

/**
 * 执行批量连接。显式 targetId 供「引用组 → 选中的下游节点」使用：
 * 此时目标不必在 nodeIds 里，nodeIds 全部作为源。
 */
export function batchConnectSelection(
  workflow: WorkflowDocument,
  nodeIds: readonly WorkflowNodeId[],
  options: { targetId?: WorkflowNodeId } = {},
): BatchConnectResult {
  const uniqueIds = [...new Set(nodeIds)];
  const targetId = options.targetId ?? pickBatchConnectTarget(workflow, uniqueIds);
  if (!targetId) {
    return { workflow, targetId: null, added: 0, skipped: uniqueIds.length };
  }
  const target = workflow.nodes.find((node) => node.id === targetId);
  if (!target || !isRenderableNode(target)) {
    return { workflow, targetId: null, added: 0, skipped: uniqueIds.length };
  }
  const sourceIds = uniqueIds.filter((id) => id !== targetId);
  let next = workflow;
  let added = 0;
  let skipped = 0;
  for (const sourceId of sourceIds) {
    const blocked = getConnectionBlockReason(next, sourceId, targetId);
    if (blocked) {
      skipped += 1;
      continue;
    }
    const connected = connectWorkflowNodes(next, sourceId, targetId, "reference");
    if (!connected.edgeId) {
      skipped += 1;
      continue;
    }
    next = connected.workflow;
    added += 1;
  }
  return { workflow: added ? next : workflow, targetId, added, skipped };
}

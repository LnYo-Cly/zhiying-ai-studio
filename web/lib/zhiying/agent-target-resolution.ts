import { getWorkflowNode, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId } from "./workflow-model";

/**
 * Agent 操作目标消解降级链（W2b）：精确 id → 名称/标签匹配 → 安全上下文默认。
 * 参照 Kimu ChatBox：无 id 按名字子串、再不中按上下文兜底、失败产可读文本。
 *
 * 消解决策可追溯：每次调用返回 { nodeId, via, receipt }，via 记录命中的级别，
 * receipt 是面向用户/审批回执的可读文本（失败也不静默吞）。
 */

export type AgentTargetVia = "id" | "name" | "context";

export interface AgentTargetHint {
  /** 模型给的 id 形态字段（nodeId/targetNodeId/source/target…）；不是库内 id 时按名称再试。 */
  ref?: string;
  /** 显式名称字段（nodeName/title/sourceName/targetName…），优先于 ref 进名称级。 */
  name?: string;
}

export interface AgentTargetContext {
  /** 画布当前选中节点（安全上下文兜底的首选）。 */
  selectedNodeId?: WorkflowNodeId | null;
  /** 本批次刚物化的节点（链式操作「生成→连线」的自然终点）。 */
  lastInsertedId?: WorkflowNodeId | null;
}

export interface AgentTargetResolution {
  nodeId: WorkflowNodeId | null;
  via: AgentTargetVia | null;
  receipt: string;
}

const norm = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

function titleOf(node: WorkflowNode | undefined) {
  return node?.title?.trim() || String(node?.id ?? "");
}

/** 名称级：先规范化全等，再唯一子串（≥2 字符才做模糊匹配，单子串命中率失真）。 */
function matchByName(workflow: WorkflowDocument, query: string): { node?: WorkflowNode; ambiguous?: WorkflowNode[] } {
  const q = norm(query);
  if (!q) return {};
  const nodes = workflow.nodes;
  const exact = nodes.find((node) => norm(node.title) === q);
  if (exact) return { node: exact };
  if (q.length < 2) return {};
  const partial = nodes.filter((node) => norm(node.title).includes(q));
  if (partial.length === 1) return { node: partial[0] };
  if (partial.length > 1) return { ambiguous: partial };
  return {};
}

/**
 * 三级消解。`allowContext=false` 用于删类等高风险操作——不拿「当前选中」兜底。
 * 名称候选顺序：显式 name → ref（模型常把名字塞进 id 字段）。
 */
export function resolveAgentNodeTarget(
  workflow: WorkflowDocument,
  hint: AgentTargetHint,
  context: AgentTargetContext = {},
  options: { allowContext?: boolean } = {},
): AgentTargetResolution {
  const ref = hint.ref?.trim() ?? "";
  const display = hint.name?.trim() || ref;

  if (ref) {
    const byId = getWorkflowNode(workflow, ref as WorkflowNodeId);
    if (byId) return { nodeId: byId.id, via: "id", receipt: `按 id 命中节点「${titleOf(byId)}」` };
  }

  for (const query of [hint.name, ref].filter((value): value is string => Boolean(value?.trim()))) {
    const { node, ambiguous } = matchByName(workflow, query);
    if (node) return { nodeId: node.id, via: "name", receipt: `「${query.trim()}」按名称匹配到节点「${titleOf(node)}」` };
    if (ambiguous) {
      const candidates = ambiguous.slice(0, 3).map((item) => `「${titleOf(item)}」`).join("、");
      return { nodeId: null, via: null, receipt: `「${query.trim()}」匹配到 ${ambiguous.length} 个节点（${candidates}${ambiguous.length > 3 ? " 等" : ""}），无法确定目标` };
    }
  }

  if (options.allowContext) {
    const fallback = (context.selectedNodeId ? getWorkflowNode(workflow, context.selectedNodeId) : undefined)
      ?? (context.lastInsertedId ? getWorkflowNode(workflow, context.lastInsertedId) : undefined);
    if (fallback) {
      const source = context.selectedNodeId && fallback.id === context.selectedNodeId ? "当前选中" : "最近新增";
      const prefix = display ? `「${display}」未命中，` : "未指定目标，";
      return { nodeId: fallback.id, via: "context", receipt: `${prefix}回落到${source}节点「${titleOf(fallback)}」` };
    }
  }

  return { nodeId: null, via: null, receipt: display ? `找不到目标节点「${display}」` : "未提供可消解的目标节点" };
}

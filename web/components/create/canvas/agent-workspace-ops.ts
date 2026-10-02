import { addWorkflowNode, createWorkflowId, getWorkflowNode, removeWorkflowNode, type WorkflowEdgeKind, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getSpawnPosition } from "@/components/create/canvas/canvas-utils";
import type { AgentOperation, AgentOperationKind } from "@/lib/zhiying/agent-operation-model";
import type { WorkspaceOp, WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";
import type { WorldbookEntry, WorldbookEntryKind } from "@/lib/zhiying/worldbook-model";
import { isTimelineAgentOpKind, planTimelineWorkspaceOp } from "@/lib/zhiying/agent-timeline-ops";
import type { TimelineProject } from "@/components/canvas/script/smart-clip/timeline-model";
import { resolveAgentNodeTarget, type AgentTargetVia } from "@/lib/zhiying/agent-target-resolution";

const WORLDBOOK_ENTRY_KINDS = new Set<string>(["character", "scene", "relationship", "rule", "timeline"]);

/** 模型给的 entry 缺省补齐为合法 WorldbookEntry；kind 越界归入 rule（最保守的可注入约束类型）。 */
function worldbookEntryFromPayload(raw: Record<string, unknown>, fallbackId: string): WorldbookEntry {
  const text = (key: string) => typeof raw[key] === "string" ? String(raw[key]).trim() : "";
  const kind = WORLDBOOK_ENTRY_KINDS.has(text("kind")) ? text("kind") as WorldbookEntryKind : "rule";
  return {
    id: text("id") || fallbackId,
    kind,
    title: text("title") || "未命名条目",
    summary: text("summary"),
    details: text("details"),
    tags: Array.isArray(raw.tags) ? raw.tags.filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0).map((tag) => tag.trim()) : [],
    hard: raw.hard === true || kind === "rule",
    updatedAt: new Date().toISOString(),
  };
}

/** 应用后的选中语义：added=选中新插入节点；clear=清空；set=选中指定节点（select-nodes）。 */
export type AgentPlannedSelection =
  | { kind: "added"; index: number }
  | { kind: "clear" }
  | { kind: "set"; nodeId: WorkflowNodeId };

/**
 * 消解决策记录（W2b）：每条 attempted 消解记一档——用了哪一级（id/name/context）、
 * 是否先 pending 后命中、失败的Readable回执文本。随审批投递落库，也在消息警示里露出。
 */
export interface AgentOpResolution {
  opId: string;
  kind: AgentOperationKind;
  outcome: "applied" | "pending-resolved" | "skipped";
  via?: AgentTargetVia;
  /** 可读回执（成功含消解路径，失败含原因/候选）。 */
  note: string;
}

export function buildWorkspaceOpsFromAgent(operations: AgentOperation[], current: WorkspaceSnapshot, selectedNodeId: WorkflowNodeId | null, readString: (value: unknown) => string) {
  const ops: WorkspaceOp[] = [];
  const touchedNodeIds = new Set<WorkflowNodeId>();
  const resolutions: AgentOpResolution[] = [];
  let selection: AgentPlannedSelection | undefined;
  let addedCount = 0;
  let working = current.workflow;
  let lastInserted: WorkflowNode | undefined;
  // timeline.* 词表：同批次连击同一 smart-clip 节点时按序接续工程快照。
  const timelineWorking = new Map<WorkflowNodeId, TimelineProject>();
  // 两阶段引用（Kimu pendingResizeRequests 模式）：目标未物化的 op 先入 pending，
  // 主循环跑完（add-node 等新实体已落 working）再补消解；仍不中→可读回执 skipped。
  const pending: AgentOperation[] = [];

  const ctx = () => ({ selectedNodeId, lastInsertedId: lastInserted?.id });
  // 每个待消解 op 的最近一次失败回执（歧义候选/找不到等细节），pending 二轮仍失败时带出。
  const lastFailure = new Map<string, string>();

  function record(operation: AgentOperation, outcome: AgentOpResolution["outcome"], note: string, via?: AgentTargetVia) {
    resolutions.push({ opId: operation.id, kind: operation.kind, outcome, via, note });
  }

  /** 消解单个目标引用；null = 未命中（deferral 由调用方决定）。 */
  function resolveRef(operation: AgentOperation, ref: string | undefined, name: string | undefined, allowContext: boolean) {
    return resolveAgentNodeTarget(working, { ref, name }, ctx(), { allowContext });
  }

  /** 消解未中：存具体回执（歧义/找不到），并标记需延后。 */
  function defer(operation: AgentOperation, receipt: string): false {
    lastFailure.set(operation.id, receipt);
    return false;
  }

  /** 返回 false = 需要延后重试（目标未物化）。 */
  function planOp(operation: AgentOperation, deferred: boolean): boolean {
    const pendingResolved = (via: AgentTargetVia | null | undefined, receipt: string) => record(operation, deferred ? "pending-resolved" : "applied", deferred ? `目标未物化→已补执行：${receipt}` : receipt, via ?? undefined);

    if (isTimelineAgentOpKind(operation.kind)) {
      const resolved = resolveRef(operation, operation.targetNodeId ?? (typeof operation.payload?.nodeId === "string" ? operation.payload.nodeId : undefined), operation.targetNodeName, true);
      if (!resolved.nodeId) return defer(operation, resolved.receipt);
      const plannedOp = planTimelineWorkspaceOp({ ...operation, targetNodeId: resolved.nodeId }, working, timelineWorking);
      if (!plannedOp) { record(operation, "skipped", `${resolved.receipt}；但时间线参数非法或不适用，已跳过`); return true; }
      ops.push(plannedOp.op);
      touchedNodeIds.add(plannedOp.nodeId);
      pendingResolved(resolved.via, resolved.receipt);
      return true;
    }
    if (operation.kind === "add-node" && operation.nodeKind) {
      const anchor = selectedNodeId ? getWorkflowNode(working, selectedNodeId) : undefined;
      const position = getSpawnPosition(operation.nodeKind, lastInserted ?? anchor, working);
      const title = readString(operation.payload?.title);
      // 规划期先铸 id：ops 与 working 用同一实体 id，后续 op（连线/选中）引用的即最终节点。
      const nodeId = createWorkflowId("node") as WorkflowNodeId;
      ops.push({ kind: "add-node", nodeKind: operation.nodeKind, position, nodeId, connectFromNodeId: anchor?.id, title, status: "default" });
      const inserted = addWorkflowNode(working, operation.nodeKind, position, { nodeId, connectFromNodeId: anchor?.id, title, status: "default" });
      working = inserted.workflow; lastInserted = inserted.nodeId ? getWorkflowNode(working, inserted.nodeId) : undefined; selection = { kind: "added", index: addedCount++ }; if (anchor?.id) touchedNodeIds.add(anchor.id);
      return true;
    }
    if (operation.kind === "delete-node") {
      // 删类高风险：不做上下文兜底，只认 id/名称消解。
      const resolved = resolveRef(operation, operation.targetNodeId, operation.targetNodeName, false);
      if (!resolved.nodeId) return defer(operation, resolved.receipt);
      ops.push({ kind: "delete-node", nodeId: resolved.nodeId });
      touchedNodeIds.add(resolved.nodeId);
      working = removeWorkflowNode(working, resolved.nodeId);
      selection = { kind: "clear" };
      pendingResolved(resolved.via, resolved.receipt);
      return true;
    }
    if (operation.kind === "update-node") {
      const resolved = resolveRef(operation, operation.targetNodeId, operation.targetNodeName, true);
      if (!resolved.nodeId) return defer(operation, resolved.receipt);
      ops.push({ kind: "update-node", nodeId: resolved.nodeId, status: typeof operation.payload?.status === "string" ? operation.payload.status as WorkflowNode["status"] : "active", title: readString(operation.payload?.title), summary: readString(operation.payload?.summary) });
      touchedNodeIds.add(resolved.nodeId);
      pendingResolved(resolved.via, resolved.receipt);
      return true;
    }
    if (operation.kind === "connect-nodes") {
      const source = resolveRef(operation, operation.sourceNodeId, operation.sourceNodeName, true);
      const target = resolveRef(operation, operation.targetNodeId, operation.targetNodeName, true);
      if (!source.nodeId || !target.nodeId) {
        return defer(operation, [
          !source.nodeId ? `源 ${source.receipt}` : "",
          !target.nodeId ? `目标 ${target.receipt}` : "",
        ].filter(Boolean).join("；"));
      }
      // 与人手拖线同一语义：connectWorkflowNodes 幂等（重边/非法端点 no-op）。
      const edgeKind = typeof operation.payload?.edgeKind === "string" ? operation.payload.edgeKind as WorkflowEdgeKind : undefined;
      ops.push({ kind: "connect-nodes", sourceNodeId: source.nodeId, targetNodeId: target.nodeId, edgeKind });
      touchedNodeIds.add(source.nodeId); touchedNodeIds.add(target.nodeId);
      const via: AgentTargetVia = source.via === "context" || target.via === "context" ? "context" : source.via === "name" || target.via === "name" ? "name" : "id";
      pendingResolved(via, `源 ${source.receipt}；目标 ${target.receipt}`);
      return true;
    }
    if (operation.kind === "select-nodes") {
      // select 不做上下文兜底：引用失效时选中当前选中项是无效且掩盖错误的动作。
      const refs = (Array.isArray(operation.payload?.nodeIds) ? operation.payload.nodeIds : [operation.targetNodeId ?? operation.targetNodeName]).filter((ref): ref is string => typeof ref === "string" && Boolean(ref.trim()));
      const resolvedIds = refs.map((ref) => resolveRef(operation, ref, undefined, false).nodeId).filter((id): id is WorkflowNodeId => Boolean(id));
      if (!resolvedIds.length) return defer(operation, `${refs.length} 个目标全部未命中`);
      selection = { kind: "set", nodeId: resolvedIds[0] };
      for (const id of resolvedIds) touchedNodeIds.add(id);
      pendingResolved(undefined, `选中 ${resolvedIds.length} 个节点${resolvedIds.length < refs.length ? `（${refs.length - resolvedIds.length} 个目标未命中）` : ""}`);
      return true;
    }
    if (operation.kind === "upsert-worldbook-entry" && operation.payload?.entry && typeof operation.payload.entry === "object") {
      ops.push({ kind: "upsert-worldbook-entry", entry: worldbookEntryFromPayload(operation.payload.entry as Record<string, unknown>, `world_agent_${Date.now()}_${ops.length}`) });
      return true;
    }
    if (operation.kind === "generate-video") {
      const video = working.nodes.find((node) => node.kind === "video");
      if (video) { ops.push({ kind: "update-node", nodeId: video.id, status: "generating" }); touchedNodeIds.add(video.id); }
      return true;
    }
    record(operation, "skipped", `暂不支持的操作类型 ${operation.kind}`);
    return true;
  }

  for (const operation of operations) {
    if (!planOp(operation, false)) pending.push(operation);
  }
  for (const operation of pending) {
    if (!planOp(operation, true)) {
      // 二次消解仍失败：带出最近一次的具体回执（歧义候选/找不到），不静默吞。
      const detail = lastFailure.get(operation.id) ?? `${operation.kind} 目标始终未物化`;
      record(operation, "skipped", `${operation.kind} 跳过：${detail}`);
    }
  }

  const skipped = resolutions.filter((item) => item.outcome === "skipped").length;
  const skippedKinds = resolutions.filter((item) => item.outcome === "skipped").map((item) => item.kind);
  return { ops, touchedNodeIds, selection, skipped, skippedKinds, resolutions };
}

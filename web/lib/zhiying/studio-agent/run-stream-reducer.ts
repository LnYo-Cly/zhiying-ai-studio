/**
 * SSE 事件 → assistant 消息 parts 的归并状态机（契约 §10.1/§10.2）。
 * 纯函数：不碰网络、不碰 React，供 use-agent-session 与单测共用。
 */
import type { AgentPendingAsync, AskUserPending } from "./client";
import type { AgentApproval, AgentMessagePart, AgentSseEvent } from "./types";

export type RunStreamPhase = "idle" | "streaming" | "waiting_user" | "waiting_approval" | "waiting_async" | "done";

/** Y7-PR3 批生命周期提示（batch.submitted / batch.completed）。 */
export type AgentBatchHint = { kind: "submitted" | "completed"; batchId: string };

export type RunStreamState = {
  phase: RunStreamPhase;
  runStatus: "queued" | "running" | "waiting_user" | "waiting_approval" | "waiting_async" | "succeeded" | "failed" | "cancelled" | "idle";
  parts: AgentMessagePart[];
  /** 当前流式文本/思考段的 partId（契约允许无 partId；变化即开新段）。 */
  openTextKey: string | undefined;
  /** approval.requested 事件里的 durable APPROVAL wait（审批卡数据源）。 */
  pendingApproval: AgentApproval | null;
  /** generation.submitted/run.waiting_async：durable ASYNC wait（生成中卡片数据源）。 */
  pendingAsync: AgentPendingAsync | null;
  pendingAskUser: AskUserPending | null;
  error: { code: string; message: string } | null;
  /**
   * Y7-PR3 批生命周期提示：batch.submitted / batch.completed 只驱动看板轮询启停与提示，
   * 绝不作为批的最终状态（权威数据源是 GET /generation-batches/{batchId}）。
   */
  batchHint: AgentBatchHint | null;
  /** assistant.message 事件携带的本回合输入 Token（上下文用量环数据源）。 */
  tokenInput?: number | null;
  /** Y3-PR1：同一事件携带的输出/缓存/推理桶；null = 渠道未上报。 */
  tokenOutput?: number | null;
  cacheReadTokens?: number | null;
  cacheCreationTokens?: number | null;
  reasoningTokens?: number | null;
  /** 本回合实际扣费积分（SSE 随 assistant.message 下发）；0 = 未扣费。 */
  creditsCharged?: number | null;
};

export const initialRunStreamState: RunStreamState = {
  phase: "idle",
  runStatus: "idle",
  parts: [],
  openTextKey: undefined,
  pendingApproval: null,
  pendingAsync: null,
  pendingAskUser: null,
  error: null,
  batchHint: null,
};

export function applyRunStreamEvent(state: RunStreamState, event: AgentSseEvent): RunStreamState {
  const payload = event.payload ?? {};
  switch (event.type) {
    case "run.started":
      return { ...state, phase: "streaming", runStatus: "running" };
    case "assistant.delta":
      // 契约 §12.1：assistant.delta 是段快照，按 partId 替换（非拼接）；reasoning 仍为增量。
      return { ...state, phase: "streaming", ...applyTextSnapshot(state, "text", str(payload.text), strOrUndefined(payload.partId)) };
    case "reasoning.delta":
      return { ...state, phase: "streaming", ...appendDelta(state, "reasoning", str(payload.text), strOrUndefined(payload.partId)) };
    case "tool.started":
      return { ...state, phase: "streaming", parts: upsertToolPart(state.parts, { toolName: str(payload.toolName), callId: str(payload.callId), state: "running", args: recordOrUndefined(payload.args) }) };
    case "tool.finished":
      return { ...state, phase: "streaming", parts: upsertToolPart(state.parts, { toolName: str(payload.toolName), callId: str(payload.callId), state: "finished", result: recordOrUndefined(payload.result), ok: typeof payload.ok === "boolean" ? payload.ok : undefined }) };
    case "task.updated":
      return {
        ...state,
        phase: "streaming",
        parts: upsertTaskPart(state.parts, { taskId: str(payload.taskId), title: str(payload.title), status: str(payload.status), detail: recordOrUndefined(payload.detail) }),
      };
    // 压缩是一次真实的段边界（发生在两个 step 之间）：先收口当前段，再插分隔条。
    case "memory.compacted":
      return { ...state, parts: [...state.parts.map(finalizePart), compactionPart(payload)] };
    case "memory.compaction_failed":
      return { ...state, parts: [...state.parts.map(finalizePart), compactionFailurePart(payload)] };
    case "sources.message": {
      const sources = Array.isArray(payload.sources) ? payload.sources : [];
      const sourceParts: AgentMessagePart[] = sources.flatMap((raw) => {
        if (!raw || typeof raw !== "object") return [];
        const item = raw as Record<string, unknown>;
        return [{ type: "source" as const, sourceId: str(item.sourceId), label: str(item.label), uri: strOrUndefined(item.uri) }];
      });
      return { ...state, phase: "streaming", parts: [...state.parts, ...sourceParts] };
    }
    case "approval.requested": {
      const approval = payload.approval as AgentApproval | undefined;
      // 挂起后不会再有 tool.finished：仍 running 的工具段必须在此收口，否则工具卡永久转圈。
      return { ...state, phase: "waiting_approval", runStatus: "waiting_approval", parts: state.parts.map(finalizeStoppedPart), pendingApproval: approval ?? null };
    }
    case "run.waiting_approval":
      return { ...state, phase: "waiting_approval", runStatus: "waiting_approval", parts: state.parts.map(finalizeStoppedPart) };
    case "generation.submitted": {
      const taskId = strOrUndefined(payload.taskId);
      const waitId = strOrUndefined(payload.waitId);
      return { ...state, phase: "waiting_async", runStatus: "waiting_async", parts: state.parts.map(finalizeStoppedPart),
        pendingAsync: waitId ? { waitId, taskId } : state.pendingAsync };
    }
    case "batch.submitted":
    case "batch.completed": {
      const batchId = strOrUndefined(payload.batchId);
      if (!batchId) return state;
      return { ...state, batchHint: { kind: event.type === "batch.completed" ? "completed" : "submitted", batchId } };
    }
    case "run.waiting_async": {
      const waitId = strOrUndefined(payload.waitId);
      const taskId = strOrUndefined(payload.operationId) ?? strOrUndefined(payload.taskId);
      return { ...state, phase: "waiting_async", runStatus: "waiting_async", parts: state.parts.map(finalizeStoppedPart),
        pendingAsync: state.pendingAsync ?? (waitId ? { waitId, taskId } : null) };
    }
    case "ask_user.requested": {
      const askUser = payload.askUser as AskUserPending | undefined;
      return { ...state, phase: "waiting_user", runStatus: "waiting_user", parts: state.parts.map(finalizeStoppedPart), pendingAskUser: askUser ?? null };
    }
    case "run.waiting_user":
      return { ...state, phase: "waiting_user", runStatus: "waiting_user", parts: state.parts.map(finalizeStoppedPart) };
    case "assistant.message": {
      const text = str(payload.text);
      const tokenInput = numOrNull(payload.tokenInput);
      let parts = state.parts.map(finalizeStoppedPart);
      if (text && !parts.some((part) => part.type === "text")) parts = [...parts, { type: "text", text, state: "done" as const }];
      return {
        ...state, parts, tokenInput,
        tokenOutput: numOrNull(payload.tokenOutput),
        cacheReadTokens: numOrNull(payload.cacheReadTokens),
        cacheCreationTokens: numOrNull(payload.cacheCreationTokens),
        reasoningTokens: numOrNull(payload.reasoningTokens),
        creditsCharged: numOrNull(payload.creditsCharged),
      };
    }
    case "run.succeeded":
      return { ...state, phase: "done", runStatus: "succeeded", parts: state.parts.map(finalizeStoppedPart) };
    case "run.failed":
      return { ...state, phase: "done", runStatus: "failed", parts: state.parts.map(finalizeStoppedPart), error: { code: str(payload.code), message: str(payload.message) } };
    case "run.cancelled":
      return { ...state, phase: "done", runStatus: "cancelled", parts: state.parts.map(finalizeStoppedPart) };
    default:
      return state; // ping 及未知类型
  }
}

/** run 终态事件：收到后 SSE 订阅应自然结束，不再重连。 */
export function isTerminalRunEvent(event: AgentSseEvent) {
  return event.type === "run.succeeded" || event.type === "run.failed" || event.type === "run.cancelled";
}

/** SSE 收线条件：终态，或 run 暂停等用户输入/审批/异步生成（契约 §10.3，该流不会再有事件）。 */
export function isStreamEndEvent(event: AgentSseEvent) {
  return isTerminalRunEvent(event) || event.type === "run.waiting_user"
      || event.type === "run.waiting_approval" || event.type === "run.waiting_async";
}

// —— 内部：parts 归并 ——

/** 段快照替换（契约 §12.1）：同 partId 覆盖 text；不存在则按到达顺序新建。无 partId 兼容为 text_0。 */
function applyTextSnapshot(state: RunStreamState, kind: "text" | "reasoning", text: string, partId: string | undefined): Pick<RunStreamState, "parts" | "openTextKey"> {
  const key = partId ?? "text_0";
  // 开新段即收口旧段：同一时刻只允许一个段处于 streaming（契约 §10.1），
  // 否则历史思考块会一直显示「思考中…」并被流式期强制展开。
  const parts = state.parts.map(finalizePart);
  const index = parts.findIndex((part) => part.type === kind && (part.partId ?? "text_0") === key);
  if (index >= 0) {
    parts[index] = { ...parts[index], text, state: "streaming" } as AgentMessagePart;
    return { parts, openTextKey: key };
  }
  return { parts: [...parts, { type: kind, text, partId: key, state: "streaming" as const }], openTextKey: key };
}

function appendDelta(state: RunStreamState, kind: "text" | "reasoning", text: string, partId: string | undefined): Pick<RunStreamState, "parts" | "openTextKey"> {
  const parts = state.parts.map(finalizePart);
  const last = parts[parts.length - 1];
  if (last && last.type === kind && state.openTextKey === partId) {
    parts[parts.length - 1] = { ...last, text: last.text + text, state: "streaming" };
    return { parts, openTextKey: partId };
  }
  return { parts: [...parts, { type: kind, text, state: "streaming" as const }], openTextKey: partId };
}

function finalizePart(part: AgentMessagePart): AgentMessagePart {
  if (part.type === "text" || part.type === "reasoning") return { ...part, state: "done" };
  return part;
}

/** run 挂起/终止用：段切换不收口工具（工具由 tool.finished 收口），但 turn 停下后仍 running 的工具必须收口。 */
function finalizeStoppedPart(part: AgentMessagePart): AgentMessagePart {
  if (part.type === "tool" && part.state === "running") return { ...part, state: "finished", interrupted: true, ok: false };
  return finalizePart(part);
}

type ToolPart = Extract<AgentMessagePart, { type: "tool" }>;
type TaskPart = Extract<AgentMessagePart, { type: "task" }>;
type CompactionPart = Extract<AgentMessagePart, { type: "compaction" }>;

/** Y3-PR2：压缩成功 → 分隔条（已压缩 N 条历史，保留最近 M 条）。 */
function compactionPart(payload: Record<string, unknown>): CompactionPart {
  return {
    type: "compaction",
    summarizedItems: numOrZero(payload.summarizedItems),
    keptItems: numOrZero(payload.keptItems),
    summary: str(payload.summary),
  };
}

/** 失败只提示「建议新建会话」，绝不宣称压缩成功（memory 条目未丢）。 */
function compactionFailurePart(payload: Record<string, unknown>): CompactionPart {
  return { type: "compaction", summarizedItems: 0, keptItems: 0, failed: true, reason: strOrUndefined(payload.reason) };
}

function upsertToolPart(parts: AgentMessagePart[], incoming: Partial<ToolPart> & Pick<ToolPart, "toolName" | "callId" | "state">): AgentMessagePart[] {
  const index = parts.findIndex((part) => part.type === "tool" && part.callId === incoming.callId);
  if (index < 0) return [...parts, { type: "tool" as const, ...stripUndefined(incoming) } as ToolPart];
  const next = [...parts];
  const existing = parts[index] as ToolPart;
  next[index] = { ...existing, ...stripUndefined(incoming), toolName: incoming.toolName || existing.toolName };
  return next;
}

function upsertTaskPart(parts: AgentMessagePart[], incoming: Omit<TaskPart, "type">): AgentMessagePart[] {
  const index = parts.findIndex((part) => part.type === "task" && part.taskId === incoming.taskId);
  if (index < 0) return [...parts, { type: "task" as const, ...incoming }];
  const next = [...parts];
  const existing = parts[index] as TaskPart;
  next[index] = { ...existing, title: incoming.title, status: incoming.status, detail: incoming.detail ?? existing.detail };
  return next;
}

function stripUndefined<T extends Record<string, unknown>>(value: T): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) if (item !== undefined) result[key] = item;
  return result as Partial<T>;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function numOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function numOrZero(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function strOrUndefined(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

function recordOrUndefined(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

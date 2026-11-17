import type {
  AgentApproval,
  AgentMessage,
  AgentSession,
  ApprovalDecisionResult,
  BatchApprovalItemEdit,
  BatchQuote,
  GenerationBatchDetail,
  ModelCatalogItem,
  SendMessageResponse,
} from "./types";
import { api } from "@/lib/auth/auth-client";

export type AskUserOption = {
  id: string;
  /** 用户可读展示文本；存量行可能被写成 `{label=X, value=Y}` Java dump，渲染前解包。 */
  label: string;
  /** 模型自设计的答案 token（模型 slug/节点 ID），仅与 label 不同才下发。 */
  value?: string;
};

export type AskUserQuestionData = {
  id?: string;
  question: string;
  reason?: string | null;
  options?: AskUserOption[];
  allowFreeText?: boolean;
  defaultChoice?: string | null;
  /** 多选题（复选框）；缺省单选。 */
  multiple?: boolean;
};

export type AskUserAnswerInput = { questionId?: string; optionIds?: string[]; freeText?: string };

export type AskUserPending = {
  id: string;
  runId: string;
  sessionId: string;
  status: string;
  request: {
    type?: string;
    question?: string;
    allowFreeText?: boolean;
    options?: AskUserOption[];
    /** 多题问卷结构（新）；旧 pending 行只有顶层单题快照，前端兜底合成。 */
    questions?: AskUserQuestionData[];
  };
  createdAt?: string;
};

export function listModels(modality?: string) {
  const q = modality ? `?modality=${encodeURIComponent(modality)}` : "";
  return api<ModelCatalogItem[]>(`/api/v1/studio/models${q}`);
}

export function openSession(body: {
  workspaceId: string;
  projectId?: string;
  title?: string;
  modelId?: string;
  selectedSkillIds?: string[];
  permissionMode?: import("./types").AgentPermissionMode;
}) {
  return api<AgentSession>("/api/v1/studio/agent/sessions", { method: "POST", body });
}

/** 归档会话（「新建对话」把当前会话收进历史；新会话由下一条消息懒建，避免空会话堆积）。 */
export function archiveSession(sessionId: string) {
  return api<AgentSession>(`/api/v1/studio/agent/sessions/${sessionId}/archive`, { method: "POST" });
}

export function restoreSession(sessionId: string) {
  return api<AgentSession>(`/api/v1/studio/agent/sessions/${sessionId}/restore`, { method: "POST" });
}

export function renameSession(sessionId: string, title: string) {
  return api<AgentSession>(`/api/v1/studio/agent/sessions/${encodeURIComponent(sessionId)}/title`, {
    method: "POST",
    body: { title },
  });
}

export function listSessions(workspaceId: string) {
  return api<AgentSession[]>(
    `/api/v1/studio/agent/sessions?workspaceId=${encodeURIComponent(workspaceId)}`,
  );
}

export function listMessages(sessionId: string) {
  return api<AgentMessage[]>(`/api/v1/studio/agent/sessions/${sessionId}/messages`);
}

export function listPendingAskUser(sessionId: string) {
  return api<AskUserPending[]>(
    `/api/v1/studio/agent/sessions/${encodeURIComponent(sessionId)}/ask-user/pending`,
  );
}

/** Latest open run for reattach after refresh; 204 → null. */
export async function getOpenRun(sessionId: string) {
  const run = await api<import("./types").AgentRun | undefined>(
    `/api/v1/studio/agent/sessions/${encodeURIComponent(sessionId)}/open-run`,
  );
  return run ?? null;
}

export function getRun(runId: string) {
  return api<import("./types").AgentRun>(
    `/api/v1/studio/agent/runs/${encodeURIComponent(runId)}`,
  );
}

export function sendMessage(
  sessionId: string,
  body: {
    text: string;
    attachments?: import("./types").AgentSendAttachment[];
    clientRequestId?: string;
    selectedSkillIds?: string[];
    workspaceSnapshot?: Record<string, unknown>;
    permissionMode?: import("./types").AgentPermissionMode;
  },
) {
  return api<SendMessageResponse>(`/api/v1/studio/agent/sessions/${sessionId}/messages`, {
    method: "POST",
    body,
  });
}

/** Open durable APPROVAL waits — the approval cards this session must resolve. */
export function listPendingApprovals(sessionId: string) {
  return api<AgentApproval[]>(
    `/api/v1/studio/agent/sessions/${encodeURIComponent(sessionId)}/approvals/pending`,
  );
}

/**
 * The session's OPEN durable ASYNC_OPERATION wait (H4): the Agent parked on a
 * running generation task; the generation poller delivers the terminal result
 * and the same execution resumes on a `resume_async` run. `runId` is the parked
 * agent run (cancel target); it is attached client-side from the stream/snapshot.
 */
export type AgentPendingAsync = { waitId: string; taskId?: string; executionId?: string; runId?: string };

export async function listPendingAsync(sessionId: string): Promise<AgentPendingAsync | null> {
  const pending = await api<AgentPendingAsync | undefined>(
    `/api/v1/studio/agent/sessions/${encodeURIComponent(sessionId)}/async/pending`,
  );
  return pending ?? null;
}

/**
 * Deliver the user's decision into a durable APPROVAL wait. An approved
 * request_generation creates the generation task + freezes credits server-side;
 * the parked harness execution then resumes on a `resume_approval` run.
 */
export function deliverApproval(
  sessionId: string,
  waitId: string,
  body: {
    decision: "approve" | "reject";
    note?: string;
    workspaceSnapshot?: Record<string, unknown>;
    /** Host-apply receipt for approved ops batches (agent_approval_resolution + trace output). */
    opsApplied?: number;
    opsSkipped?: number;
    skippedKinds?: string[];
    /** Y7-PR3：批量生成审批的服务端报价 id 与逐项编辑（只含 index/selected/modelId/spec）。 */
    quoteId?: string;
    items?: BatchApprovalItemEdit[];
  },
) {
  return api<ApprovalDecisionResult>(
    `/api/v1/studio/agent/sessions/${encodeURIComponent(sessionId)}/approvals/${encodeURIComponent(waitId)}`,
    { method: "POST", body },
  );
}

export function answerAskUser(
  askUserId: string,
  body: { optionId?: string; freeText?: string; answers?: AskUserAnswerInput[] },
) {
  return api<SendMessageResponse>(`/api/v1/studio/agent/ask-user/${askUserId}/answer`, {
    method: "POST",
    body,
  });
}

/** Soft-cancel an in-flight run (running/queued). SSE will receive run.cancelled. */
export function cancelRun(runId: string) {
  return api<{ id: string; status: string }>(`/api/v1/studio/agent/runs/${encodeURIComponent(runId)}/cancel`, {
    method: "POST",
  });
}

/**
 * Y7-PR3：审批时逐项改模型/规格的无副作用报价（POST .../approvals/{waitId}/quote）。
 * 服务端用同一份 preflight 重新准入并按目录当前价求和；硬错误以 422
 * GENERATION_PREFLIGHT_FAILED 返回（message 形如 "item 0: ...; item 1: ..."）。
 */
export function quoteApproval(sessionId: string, waitId: string, body: { items: BatchApprovalItemEdit[] }) {
  return api<BatchQuote>(
    `/api/v1/studio/agent/sessions/${encodeURIComponent(sessionId)}/approvals/${encodeURIComponent(waitId)}/quote`,
    { method: "POST", body },
  );
}

/** Y7-PR2 制作看板：批详情（逐项 current task 快照）；批看板唯一权威数据源。 */
export function getGenerationBatch(batchId: string) {
  return api<GenerationBatchDetail>(`/api/v1/generation-batches/${encodeURIComponent(batchId)}`);
}

/**
 * 刷新页面或切回会话后的看板恢复：按会话取本人最近一批。
 * 会话没有批（或不属于本人）服务端就是 404 —— 这里折叠成 null；其它错误照常抛。
 */
export async function getLatestSessionBatch(sessionId: string): Promise<GenerationBatchDetail | null> {
  try {
    return await api<GenerationBatchDetail>(
      `/api/v1/generation-batches/latest?sessionId=${encodeURIComponent(sessionId)}`,
    );
  } catch (caught) {
    if ((caught as { status?: number }).status === 404) return null;
    throw caught;
  }
}

/** 取消批内未完成项并退款，已成功项保留。 */
export function cancelGenerationBatch(batchId: string) {
  return api<GenerationBatchDetail>(`/api/v1/generation-batches/${encodeURIComponent(batchId)}/cancel`, { method: "POST" });
}

/** 批未收口时重试一个 failed 项：创建新 task，旧 task 留作审计。 */
export function retryGenerationBatchItem(batchId: string, index: number) {
  return api<GenerationBatchDetail>(
    `/api/v1/generation-batches/${encodeURIComponent(batchId)}/items/${index}/retry`,
    { method: "POST" },
  );
}

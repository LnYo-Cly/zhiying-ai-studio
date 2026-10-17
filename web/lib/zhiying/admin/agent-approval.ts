import { api } from "@/lib/auth/auth-client";

/**
 * 审批决议历史（agent_approval_resolution）：APPROVAL wait 的终态行，
 * 类型镜像后端 AgentApprovalResolution*ResponseDTO。
 */

export type AgentApprovalResolution = {
  waitId: string;
  sessionId: string;
  userId: string;
  /** 挂起在 wait 上的 run；wait 无 run 行时为 null。 */
  runId: string | null;
  /** 决议投递创建的 resume_approval run；取消行无续跑。 */
  resumeRunId: string | null;
  toolName: string | null;
  callId: string | null;
  arguments: Record<string, unknown> | null;
  verdict: "approved" | "rejected" | "timeout" | "cancelled" | string;
  note: string | null;
  taskId: string | null;
  opsApplied: number | null;
  opsSkipped: number | null;
  skippedKinds: string[];
  decidedBy: string | null;
  waitCreatedAt: string | null;
  resolvedAt: string;
};

export type AgentApprovalResolutionPage = {
  items: AgentApprovalResolution[];
  total: number;
  page: number;
  size: number;
};

export type AgentApprovalResolutionQuery = {
  userId?: string;
  sessionId?: string;
  runId?: string;
  verdict?: string;
  page?: number;
  pageSize?: number;
};

export function listAgentApprovalResolutions(query: AgentApprovalResolutionQuery = {}) {
  const params = new URLSearchParams();
  if (query.userId) params.set("userId", query.userId);
  if (query.sessionId) params.set("sessionId", query.sessionId);
  if (query.runId) params.set("runId", query.runId);
  if (query.verdict) params.set("verdict", query.verdict);
  if (query.page) params.set("page", String(query.page));
  if (query.pageSize) params.set("pageSize", String(query.pageSize));
  const q = params.toString();
  return api<AgentApprovalResolutionPage>(
    `/api/v1/admin/agent-approvals/resolutions${q ? `?${q}` : ""}`,
  );
}

/* ── 跨用户待审批队列（P2）：所有用户挂起的 APPROVAL wait ── */
export type AgentPendingApproval = {
  runId: string;
  sessionId: string;
  userId: string;
  /** 所有者侧决议要投递的 durable wait id；缺失表示挂起行未记录 wait 身份。 */
  waitId: string | null;
  toolName: string | null;
  callId: string | null;
  startedAt: string | null;
};

export type AgentPendingApprovalPage = {
  items: AgentPendingApproval[];
  total: number;
  page: number;
  size: number;
};

export function listAgentPendingApprovals(query: { page?: number; pageSize?: number } = {}) {
  const params = new URLSearchParams();
  if (query.page) params.set("page", String(query.page));
  if (query.pageSize) params.set("pageSize", String(query.pageSize));
  const q = params.toString();
  return api<AgentPendingApprovalPage>(`/api/v1/admin/agent-approvals/pending${q ? `?${q}` : ""}`);
}

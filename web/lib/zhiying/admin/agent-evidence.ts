import { api } from "@/lib/auth/auth-client";

/** 契约：GET /api/v1/admin/agent-evidence（P3 缺口 7，持久审计证据） */

export type AgentEvidenceItem = {
  evidenceId: string;
  taskId: string | null;
  executionId: string | null;
  kind: string;
  summary: string | null;
  actorKind: string | null;
  actorId: string | null;
  createdAtEpochMs: number;
};

export type AgentEvidencePage = {
  items: AgentEvidenceItem[];
  total: number;
  page: number;
  size: number;
};

export function listAgentEvidence(params: {
  taskId?: string;
  kind?: string;
  page?: number;
  pageSize?: number;
} = {}) {
  const query = new URLSearchParams();
  if (params.taskId?.trim()) query.set("taskId", params.taskId.trim());
  if (params.kind?.trim()) query.set("kind", params.kind.trim());
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("pageSize", String(params.pageSize));
  const qs = query.toString();
  return api<AgentEvidencePage>(`/api/v1/admin/agent-evidence${qs ? `?${qs}` : ""}`);
}

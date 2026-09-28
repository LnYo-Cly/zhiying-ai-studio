import { api } from "@/lib/auth/auth-client";

/* ── 供应商调用日志（provider_call_log，GET /api/v1/admin/provider-call-logs）──
 * 镜像 IProviderCallLogDao.list 的 Map 列别名；后端只回 {items,total}，
 * 分页参数是 limit/offset（页码在前端换算）。 */
export type ProviderCallLogRow = {
  id: number;
  createdAt: string | null;
  modelId: string | null;
  modality: string | null;
  operation: string | null;
  providerInstanceId: string | null;
  channelName: string | null;
  credentialId: string | null;
  owner: string | null;
  status: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
  requestId: string | null;
};

export type ProviderCallLogPage = {
  items: ProviderCallLogRow[];
  total: number;
};

export function listProviderCallLogs(params: {
  modelId?: string;
  providerInstanceId?: string;
  status?: string;
  limit?: number;
  offset?: number;
} = {}) {
  const query = new URLSearchParams();
  if (params.modelId?.trim()) query.set("modelId", params.modelId.trim());
  if (params.providerInstanceId?.trim()) {
    query.set("providerInstanceId", params.providerInstanceId.trim());
  }
  if (params.status?.trim()) query.set("status", params.status.trim());
  if (params.limit) query.set("limit", String(params.limit));
  if (params.offset) query.set("offset", String(params.offset));
  const qs = query.toString();
  return api<ProviderCallLogPage>(`/api/v1/admin/provider-call-logs${qs ? `?${qs}` : ""}`);
}

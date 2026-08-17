import { api } from "@/lib/auth/auth-client";
import type { PlanRow } from "@/lib/zhiying/billing/types";

export type { PlanRow };

/** Provider 行 —— GET /api/v1/admin/providers */
export type ProviderRow = {
  id: string;
  platformCode: string;
  displayName: string;
  baseUrl: string;
  apiKeyConfigured: boolean;
  enabled: boolean;
  sortOrder: number;
  credentialName?: string;
  credentialPurpose?: string;
};

type AdminOkResponse = { ok: boolean };

/** 用户积分响应 —— GET /api/v1/admin/users/{userId}/credits */
export type UserCreditsResponse = {
  userId: string;
  balance: number;
  plan: string;
};

/** Provider 的 POST body */
export type ProviderUpsertBody = {
  id: string;
  platformCode: string;
  displayName: string;
  baseUrl: string;
  apiKey: string;
  credentialName: string;
  credentialPurpose: "general" | "text" | "image" | "video" | "audio";
  enabled: boolean;
  sortOrder: number;
};

/** Plan 的 POST body */
export type PlanUpsertBody = {
  id: string;
  name: string;
  priceCents: number;
  creditsMonthly: number;
  modelTier: string;
  maxConcurrentGen: number;
  enabled: boolean;
  sortOrder: number;
};

/* ── Provider ── */

export function listProviders() {
  return api<ProviderRow[]>("/api/v1/admin/providers");
}

export function upsertProvider(body: ProviderUpsertBody) {
  return api<AdminOkResponse>("/api/v1/admin/providers", { method: "POST", body });
}

export function deleteProvider(id: string) {
  return api<AdminOkResponse>(`/api/v1/admin/providers/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/* ── Plan ── */

export function listPlans() {
  return api<PlanRow[]>("/api/v1/admin/plans");
}

export function upsertPlan(body: PlanUpsertBody) {
  return api<PlanRow>("/api/v1/admin/plans", { method: "POST", body });
}

/* ── User credits & subscription ── */

export function getUserCredits(userId: string) {
  return api<UserCreditsResponse>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/credits`,
  );
}

export function grantCredits(
  userId: string,
  body: { amount: number; note?: string },
) {
  return api<UserCreditsResponse>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/credits/grant`,
    { method: "POST", body },
  );
}

export function assignSubscription(
  userId: string,
  body: { planId: string },
) {
  return api<UserCreditsResponse>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/subscription`,
    { method: "POST", body },
  );
}

/* ── Model catalog（可用模型）── 后端 ModelDefinitionResponseDTO */

/** GET /api/v1/admin/models 行 —— 镜像后端 ModelDefinitionResponseDTO */
export type ModelRow = {
  id: string;
  modality: string;
  providerInstanceId: string;
  protocol: string;
  displayName: string;
  contextWindowTokens: number | null;
  supportsVision: boolean;
  supportsTools: boolean;
  enabled: boolean;
  metadataJson: string | null;
  creditCost: number;
  minModelTier: string | null;
};

/** POST /api/v1/admin/models body —— 镜像后端 SaveModelCatalogRequestDTO */
export type ModelSaveBody = {
  id: string;
  modality: string;
  providerInstanceId: string;
  protocol: string;
  displayName: string;
  contextWindowTokens: number | null;
  supportsVision: boolean;
  supportsTools: boolean;
  enabled: boolean;
  metadataJson: string | null;
  creditCost: number | null;
  minModelTier: string | null;
};

export function listModels() {
  return api<ModelRow[]>("/api/v1/admin/models");
}

export function saveModel(body: ModelSaveBody) {
  return api<ModelRow>("/api/v1/admin/models", { method: "POST", body });
}

/* ── RBAC 权限（角色 ↔ 权限码）── */

/** GET /api/v1/admin/permissions 行 —— PermissionResponseDTO */
export type PermissionRow = {
  code: string;
  name: string;
  module: string;
  description: string | null;
};

export function listPermissions() {
  return api<PermissionRow[]>("/api/v1/admin/permissions");
}

export function listRolePermissions(role: string) {
  return api<string[]>(
    `/api/v1/admin/roles/${encodeURIComponent(role)}/permissions`,
  );
}

export function replaceRolePermissions(
  role: string,
  permissionCodes: string[],
) {
  return api<{ ok: boolean }>(
    `/api/v1/admin/roles/${encodeURIComponent(role)}/permissions`,
    { method: "PUT", body: { permissionCodes } },
  );
}

/* ── 用户列表（Admin）── */

/** GET /api/v1/admin/users?q= 行 —— UserSummaryResponseDTO */
export type UserSummaryRow = {
  id: string;
  email: string;
  displayName: string | null;
  role: string;
  status: string;
  createdAt: string | null;
};

export function listUsers(q?: string) {
  const query = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  return api<UserSummaryRow[]>(`/api/v1/admin/users${query}`);
}

export function updateUserStatus(userId: string, status: "active" | "disabled" | "banned") {
  return api<UserSummaryRow>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/status`,
    { method: "POST", body: { status } },
  );
}

export function updateUserRole(userId: string, role: "user" | "staff" | "admin") {
  return api<UserSummaryRow>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/role`,
    { method: "POST", body: { role } },
  );
}

/* ── 公告管理（Admin）── portal_announcement */

/** GET /api/v1/admin/announcements 行 —— AnnouncementResponseDTO */
export type AnnouncementRow = {
  id: string;
  label: string;
  body: string;
  actionType: string | null;
  actionRef: string | null;
  expiresAt: string | null;
  dismissible: boolean;
  enabled: boolean;
  sortOrder: number;
  createdAt: string | null;
  updatedAt: string | null;
};

/** POST /api/v1/admin/announcements body —— SaveAnnouncementRequestDTO */
export type AnnouncementSaveBody = {
  id: string;
  label: string;
  body: string;
  actionType: string | null;
  actionRef: string | null;
  expiresAt: string | null;
  dismissible: boolean;
  enabled: boolean;
  sortOrder: number;
};

export function listAnnouncements() {
  return api<AnnouncementRow[]>("/api/v1/admin/announcements");
}

export function upsertAnnouncement(body: AnnouncementSaveBody) {
  return api<AnnouncementRow>("/api/v1/admin/announcements", {
    method: "POST",
    body,
  });
}

export function deleteAnnouncement(id: string) {
  return api<{ ok: boolean }>(
    `/api/v1/admin/announcements/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

/* ── Skill 目录（Admin）── AgentSkillResponseDTO / SaveAgentSkillRequestDTO */

export type SkillRow = {
  id: string;
  runtimeName: string;
  displayName: string;
  description: string | null;
  iconAssetId: string | null;
  category: string | null;
  priceCredits: number;
  enabled: boolean;
  disableModelInvocation: boolean;
  sortOrder: number;
  content: string | null;
};

export type SkillSaveBody = {
  id: string;
  runtimeName: string;
  displayName: string;
  description?: string | null;
  iconAssetId?: string | null;
  category?: string | null;
  priceCredits?: number | null;
  enabled?: boolean | null;
  disableModelInvocation?: boolean | null;
  sortOrder?: number | null;
  content?: string | null;
};

export function listSkills() {
  return api<SkillRow[]>("/api/v1/admin/skills");
}

export function saveSkill(body: SkillSaveBody) {
  return api<SkillRow>("/api/v1/admin/skills", { method: "POST", body });
}

export function deleteSkill(id: string) {
  return api<{ ok: boolean }>("/api/v1/admin/skills/delete", {
    method: "POST",
    body: { id },
  });
}

/* ── 支付订单（Admin）── */
export type OrderRow = {
  id: string;
  userId: string;
  amountCents: number;
  credits: number;
  planId?: string;
  status: string;
  gateway: string;
  gatewayOrderId: string;
  gatewayPayUrl?: string;
  gatewayCallbackData?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
};

export function listOrders(page = 1, size = 20) {
  return api<OrderRow[]>(
    `/api/v1/admin/orders?page=${encodeURIComponent(page)}&size=${encodeURIComponent(size)}`,
  );
}

/* ── 审计日志（operations_audit_log）── */
export type AuditLogRow = {
  id: string;
  actorUserId: string | null;
  action: string;
  target: string;
  result: string;
  requestId: string | null;
  metadata: string | null;
  createdAt: string;
};

export type AuditLogPage = {
  items: AuditLogRow[];
  total: number;
  page: number;
  size: number;
};

export function listAuditLogs(params: {
  q?: string;
  actionPrefix?: string;
  page?: number;
  size?: number;
  days?: number;
}) {
  const query = new URLSearchParams();
  if (params.q?.trim()) query.set("q", params.q.trim());
  if (params.actionPrefix?.trim()) query.set("actionPrefix", params.actionPrefix.trim());
  if (params.page) query.set("page", String(params.page));
  if (params.size) query.set("size", String(params.size));
  if (params.days) query.set("days", String(params.days));
  const qs = query.toString();
  return api<AuditLogPage>(`/api/v1/admin/audit-logs${qs ? `?${qs}` : ""}`);
}

/* ── Feature flags（operations_feature_flag）── */
export type FeatureFlagRow = {
  key: string;
  enabled: boolean;
  hasDbOverride: boolean;
  envDefault: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
};

export function listFeatureFlags() {
  return api<FeatureFlagRow[]>("/api/v1/admin/feature-flags");
}

export function saveFeatureFlag(body: { key: string; enabled: boolean }) {
  return api<FeatureFlagRow>("/api/v1/admin/feature-flags", { method: "POST", body });
}

/* ── 请求日志（trigger 模块内存环形缓冲，最新 1000 条）── */
export type RequestLogRow = {
  id: number;
  requestId: string | null;
  timestamp: string | null;
  httpMethod: string | null;
  handler: string | null;
  path: string | null;
  actorUserId: string | null;
  status: number;
  durationMs: number;
  args: string | null;
  result: string | null;
  errorType: string | null;
  errorMessage: string | null;
  errorStack: string | null;
};

export type RequestLogPage = {
  items: RequestLogRow[];
  total: number;
  page: number;
  size: number;
};

/** GET /api/v1/admin/request-logs —— status 为精确状态码匹配 */
export function listRequestLogs(params: {
  page?: number;
  size?: number;
  method?: string;
  status?: number;
  q?: string;
} = {}) {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.size) query.set("size", String(params.size));
  if (params.method?.trim()) query.set("method", params.method.trim().toUpperCase());
  if (params.status != null && Number.isFinite(params.status)) {
    query.set("status", String(params.status));
  }
  if (params.q?.trim()) query.set("q", params.q.trim());
  const qs = query.toString();
  return api<RequestLogPage>(`/api/v1/admin/request-logs${qs ? `?${qs}` : ""}`);
}

/* ── 系统监控（主机/JVM 遥测）── 镜像后端 SystemMonitorPort.SystemSnapshot */
export type SystemSnapshot = {
  cpu: {
    availableProcessors: number;
    systemCpuLoad: number;
    processCpuLoad: number;
    systemLoadAverage: number;
  };
  memory: {
    physicalTotal: number;
    physicalUsed: number;
    physicalFree: number;
    heapUsed: number;
    heapMax: number;
    heapCommitted: number;
    nonHeapUsed: number;
    nonHeapMax: number;
  };
  disks: Array<{
    name: string | null;
    mount: string | null;
    total: number;
    usable: number;
    free: number;
    usedPercent: number;
  }>;
  network: {
    throughputSupported: boolean;
    interfaces: Array<{
      name: string | null;
      displayName: string | null;
      up: boolean;
      mtu: number;
      ipv4: string | null;
      rxBytes: number | null;
      txBytes: number | null;
    }>;
  };
  uptimeSeconds: number;
  timestamp: string | null;
};

/** GET /api/v1/admin/system */
export function getSystemMonitor() {
  return api<SystemSnapshot>("/api/v1/admin/system");
}

/* ── 存储监控 ── 镜像后端 StorageMonitorPort.StorageSnapshot；buckets(s3)/local 二选一 */
export type StorageSnapshot = {
  type: string;
  healthy: boolean;
  buckets: Array<{
    name: string | null;
    creationDate: string | null;
    objectCountApprox: number;
  }> | null;
  local: {
    root: string | null;
    total: number;
    usable: number;
    free: number;
    usedPercent: number;
  } | null;
  message: string | null;
};

/** GET /api/v1/admin/storage */
export function getStorageMonitor() {
  return api<StorageSnapshot>("/api/v1/admin/storage");
}

/* ── LLM 用量监控（补 credit_ledger 不存的 token/延迟/错误）── */

/** GET /api/v1/admin/llm-usage/recent —— 镜像后端 LlmUsageEvent */
export type LlmUsageRow = {
  id: number;
  timestamp: string | null;
  requestId: string | null;
  userId: string | null;
  providerId: string | null;
  modelId: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheTokens: number | null; // reserved (TODO)
  ttftMs: number | null; // reserved (TODO: streaming)
  totalMs: number | null;
  status: string;
  errorMessage: string | null;
};

export type LlmUsagePage = {
  items: LlmUsageRow[];
  total: number;
  page: number;
  size: number;
};

export function listLlmUsageRecent(params: {
  page?: number;
  size?: number;
  userId?: string;
  providerId?: string;
  modelId?: string;
  status?: string;
} = {}) {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.size) query.set("size", String(params.size));
  if (params.userId?.trim()) query.set("userId", params.userId.trim());
  if (params.providerId?.trim()) query.set("providerId", params.providerId.trim());
  if (params.modelId?.trim()) query.set("modelId", params.modelId.trim());
  if (params.status?.trim()) query.set("status", params.status.trim());
  const qs = query.toString();
  return api<LlmUsagePage>(`/api/v1/admin/llm-usage/recent${qs ? `?${qs}` : ""}`);
}

/** GET /api/v1/admin/llm-usage/aggregates —— 镜像后端 LlmUsageAggregate */
export type LlmUsageAggregate = {
  day: string;
  userId: string;
  providerId: string;
  modelId: string;
  requestCount: number;
  inputTokens: number;
  outputTokens: number;
  cacheTokens: number;
  errorCount: number;
  latencyMsSum: number;
  latencyMsMax: number;
};

export function getLlmUsageAggregates(params: {
  from?: string;
  to?: string;
  userId?: string;
  modelId?: string;
} = {}) {
  const query = new URLSearchParams();
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  if (params.userId?.trim()) query.set("userId", params.userId.trim());
  if (params.modelId?.trim()) query.set("modelId", params.modelId.trim());
  const qs = query.toString();
  return api<LlmUsageAggregate[]>(`/api/v1/admin/llm-usage/aggregates${qs ? `?${qs}` : ""}`);
}

/* ── 生成任务（Admin）── GenerationTaskResponseDTO */

export type GenerationTaskRow = {
  schemaVersion: string;
  taskId: string;
  projectId: string;
  shotId?: string | null;
  model: string;
  status: string;
  candidateCount: number;
  providerTaskId?: string | null;
  candidates?: unknown[];
  error?: { code?: string; message?: string } | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
};

export function listGenerationTasks(limit = 50) {
  return api<GenerationTaskRow[]>(`/api/v1/admin/generation-tasks?limit=${encodeURIComponent(limit)}`);
}

export function cancelGenerationTask(taskId: string) {
  return api<{ ok: boolean }>(`/api/v1/admin/generation-tasks/${encodeURIComponent(taskId)}/cancel`, {
    method: "POST",
  });
}

import { api } from "@/lib/auth/auth-client";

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

/* ── 系统监控（主机/JVM 遥测）── */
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

export function getSystemMonitor() {
  return api<SystemSnapshot>("/api/v1/admin/system");
}

/* ── 存储监控 ── */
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

export function getStorageMonitor() {
  return api<StorageSnapshot>("/api/v1/admin/storage");
}

/* ── LLM 用量监控 ── */
export type LlmUsageRow = {
  id: number;
  timestamp: string | null;
  requestId: string | null;
  userId: string | null;
  providerId: string | null;
  modelId: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheTokens: number | null;
  ttftMs: number | null;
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

/* ── 生成任务（Admin）── */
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
  attemptCount?: number;
  origin?: string | null;
  intentKey?: string | null;
  ownerUserId?: string | null;
  /** Y9-G14 列表摘要：参考包提示词（≤240 字符），无则为 null。 */
  promptSummary?: string | null;
  /** Y9-G14 原始参考媒体 URI / asset:<id>；最多 8 条，data: 内联只留占位。 */
  referenceUris?: string[] | null;
};

export type GenerationTaskPage = {
  items: GenerationTaskRow[];
  total: number;
  offset: number;
  limit: number;
};

export type GenerationTaskQuery = {
  limit?: number;
  offset?: number;
  projectId?: string;
  /** exact status, or "active" for queued/submitted/running */
  status?: string;
  /** agent | replay | api */
  origin?: string;
};

export function listGenerationTasks(query: GenerationTaskQuery = {}) {
  const params = new URLSearchParams();
  if (query.limit != null) params.set("limit", String(query.limit));
  if (query.offset != null) params.set("offset", String(query.offset));
  if (query.projectId) params.set("projectId", query.projectId);
  if (query.status) params.set("status", query.status);
  if (query.origin) params.set("origin", query.origin);
  const qs = params.toString();
  return api<GenerationTaskPage>(`/api/v1/admin/generation-tasks${qs ? `?${qs}` : ""}`);
}

export function listDeadLetters(limit = 50) {
  return api<GenerationTaskRow[]>(`/api/v1/admin/generation-tasks/dead-letters?limit=${encodeURIComponent(limit)}`);
}

export function replayGenerationTask(taskId: string) {
  return api<GenerationTaskRow>(`/api/v1/admin/generation-tasks/${encodeURIComponent(taskId)}/replay`, {
    method: "POST",
  });
}

export function cancelGenerationTask(taskId: string) {
  return api<{ ok: boolean }>(`/api/v1/admin/generation-tasks/${encodeURIComponent(taskId)}/cancel`, {
    method: "POST",
  });
}

import { api } from "@/lib/auth/auth-client";

/** 契约 §11.2 Admin Agent Trace API；类型镜像后端 AgentTrace*ResponseDTO。 */

export type AgentTraceListItem = {
  traceId: string;
  runId: string;
  sessionId: string;
  userId: string;
  name: string;
  status: string;
  error: string | null;
  startedAt: string | null;
  durationMs: number | null;
  spanCount: number | null;
};

export type AgentTracePage = {
  items: AgentTraceListItem[];
  total: number;
  page: number;
  size: number;
};

export type AgentTraceSpan = {
  spanId: string;
  parentSpanId: string | null;
  name: string;
  type: string;
  status: string;
  error: string | null;
  startMs: number | null;
  endMs: number | null;
  durationMs: number | null;
  attributes: Record<string, unknown> | null;
  events: Array<Record<string, unknown>> | null;
  metrics: Record<string, unknown> | null;
};

export type AgentTraceDetail = {
  traceId: string;
  runId: string;
  sessionId: string;
  userId: string;
  spans: AgentTraceSpan[];
};

export type AgentTraceSummary = {
  from: string | null;
  to: string | null;
  traces: number | null;
  errorTraces: number | null;
  errorRate: number;
  p95DurationMs: number | null;
  totalPromptTokens: number | null;
  totalCompletionTokens: number | null;
  totalCost: number | null;
  currency: string | null;
};

export type AgentTraceReplayStep = {
  seq?: number;
  nodeType?: string;
  name?: string;
  status?: string;
  modelInput?: unknown;
  modelOutput?: unknown;
  toolArgs?: unknown;
  toolResult?: unknown;
  error?: string;
};

export type AgentTraceReplay = { runId: string; steps: AgentTraceReplayStep[] };

export type AgentTraceQuery = {
  userId?: string;
  sessionId?: string;
  runId?: string;
  status?: string;
  errorOnly?: boolean;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
};

function buildQuery(query: AgentTraceQuery) {
  const params = new URLSearchParams();
  if (query.userId) params.set("userId", query.userId);
  if (query.sessionId) params.set("sessionId", query.sessionId);
  if (query.runId) params.set("runId", query.runId);
  if (query.status) params.set("status", query.status);
  if (query.errorOnly) params.set("errorOnly", "true");
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.page) params.set("page", String(query.page));
  if (query.pageSize) params.set("pageSize", String(query.pageSize));
  const q = params.toString();
  return q ? `?${q}` : "";
}

export function listAgentTraces(query: AgentTraceQuery = {}) {
  return api<AgentTracePage>(`/api/v1/admin/agent-traces${buildQuery(query)}`);
}

export function getAgentTrace(traceId: string) {
  return api<AgentTraceDetail>(
    `/api/v1/admin/agent-traces/${encodeURIComponent(traceId)}`,
  );
}

export function getAgentTraceSummary(from?: string, to?: string) {
  return api<AgentTraceSummary>(
    `/api/v1/admin/agent-traces/summary${buildQuery({ from, to })}`,
  );
}

/** 只读重放（契约 §11.2）：模型输出取捕获值，工具不重跑副作用。 */
export function replayAgentTrace(runId: string) {
  return api<AgentTraceReplay>(
    `/api/v1/admin/agent-traces/${encodeURIComponent(runId)}/replay`,
    { method: "POST" },
  );
}

export type SpanTreeRow = { span: AgentTraceSpan; depth: number };

/** 后端返回扁平 spans；按 parentSpanId 装配为先序树行。孤儿/环挂到根层级。 */
export function buildSpanRows(spans: AgentTraceSpan[]): SpanTreeRow[] {
  const byId = new Map(spans.map((span) => [span.spanId, span]));
  const children = new Map<string | null, AgentTraceSpan[]>();
  for (const span of spans) {
    const key = span.parentSpanId && byId.has(span.parentSpanId) ? span.parentSpanId : null;
    const list = children.get(key) ?? [];
    list.push(span);
    children.set(key, list);
  }
  const rows: SpanTreeRow[] = [];
  const visited = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    for (const span of children.get(parent) ?? []) {
      if (visited.has(span.spanId)) continue;
      visited.add(span.spanId);
      rows.push({ span, depth });
      walk(span.spanId, depth + 1);
    }
  };
  walk(null, 0);
  // 环成员（parent 在集合内但树不可达）补挂根层级，保证 span 不丢。
  for (const span of spans) {
    if (!visited.has(span.spanId)) rows.push({ span, depth: 0 });
  }
  return rows;
}

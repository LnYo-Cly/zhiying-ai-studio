import type { AgentTraceSpan } from "./agent-trace";

/**
 * agent trace 的 TOOL span → 结构化工具调用视图。
 *
 * 数据形状（ai4j AgentTraceListener → JdbcAgentTraceExporter）：
 * - name = "tool:<toolName>"，type = "TOOL"
 * - attributes.tool / callId / arguments（脱敏后的 JSON 字符串，maxFieldLength=0 不截断）
 * - 结果写回 attributes.output / attributes.error（同为 JSON 字符串）
 * approval 挂起的调用在裁决前不导出 span——这里只能看到已完成的调用。
 *
 * 宿主应用回执（approved workspace_propose_ops）：续跑 turn 的 TOOL span
 * output 携带 opsApplied/opsSkipped/skippedKinds——前端 apply 时计数的
 * skipped 从此持久可查（不再只是刷新即失的瞬时 warning）。
 */

export type ToolCallOutcome = "applied" | "denied" | "error" | "done" | "open";

export type ToolCallView = {
  span: AgentTraceSpan;
  /** attributes.tool；缺失时从 name "tool:x" 剥离。 */
  toolName: string;
  callId: string | null;
  /** arguments 原文（脱敏 JSON 字符串）；未记录时为 null。 */
  argumentsRaw: string | null;
  argumentsObj: Record<string, unknown> | null;
  /** argumentsObj.ops 中的对象数组（workspace_propose_ops 等）。 */
  ops: Record<string, unknown>[];
  outputRaw: string | null;
  outputObj: Record<string, unknown> | null;
  /** 宿主应用回执（outputObj.opsApplied/opsSkipped/skippedKinds），未记录时为 null/[]。 */
  opsApplied: number | null;
  opsSkipped: number | null;
  skippedKinds: string[];
  outcome: ToolCallOutcome;
  durationMs: number | null;
  startMs: number | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function parseJsonObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    return asRecord(JSON.parse(raw));
  } catch {
    return null;
  }
}

function opsFromArgs(args: Record<string, unknown> | null): Record<string, unknown>[] {
  const ops = args?.ops;
  if (!Array.isArray(ops)) return [];
  return ops.filter((op): op is Record<string, unknown> => asRecord(op) !== null);
}

function asCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}

function outcomeOf(span: AgentTraceSpan, outputObj: Record<string, unknown> | null): ToolCallOutcome {
  if (span.status === "ERROR" || span.error) return "error";
  const status = asText(outputObj?.status);
  if (status === "approved_applied" || status === "submitted") return "applied";
  if (status === "denied") return "denied";
  if (outputObj && outputObj.ok === false) return "error";
  return outputObj ? "done" : "open";
}

/** trace detail 的全部 span → 按时间序的工具调用列表。 */
export function toolCallsFromSpans(spans: AgentTraceSpan[]): ToolCallView[] {
  return spans
    .filter((span) => span.type === "TOOL")
    .map((span) => {
      const attrs = asRecord(span.attributes);
      const argumentsRaw = asText(attrs?.arguments);
      // ai4j 记的是字符串；容忍上游改成结构化对象时直接用。
      const argumentsObj = parseJsonObject(argumentsRaw) ?? asRecord(attrs?.arguments);
      const outputRaw = asText(attrs?.output);
      const outputObj = parseJsonObject(outputRaw) ?? asRecord(attrs?.output);
      const name = asText(attrs?.tool)
        ?? (span.name.startsWith("tool:") ? span.name.slice(5) : span.name);
      return {
        span,
        toolName: name,
        callId: asText(attrs?.callId),
        argumentsRaw,
        argumentsObj,
        ops: opsFromArgs(argumentsObj),
        outputRaw,
        outputObj,
        opsApplied: asCount(outputObj?.opsApplied),
        opsSkipped: asCount(outputObj?.opsSkipped),
        skippedKinds: asStringList(outputObj?.skippedKinds),
        outcome: outcomeOf(span, outputObj),
        durationMs: span.durationMs,
        startMs: span.startMs,
      };
    })
    .sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0));
}

/** 聚合所有工具调用里提议的 ops：kind → 次数（按次数降序）。 */
export function opKindCounts(calls: ToolCallView[]): Array<{ kind: string; count: number }> {
  const counts = new Map<string, number>();
  for (const call of calls) {
    for (const op of call.ops) {
      const kind = asText(op.kind) ?? "(无 kind)";
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
}

const OP_DIGEST_KEYS = [
  "nodeId", "nodeKind", "title", "clipId", "trackId", "edge",
  "atSeconds", "toSeconds", "startSeconds", "dtSeconds", "start", "duration",
  "text", "sourceNodeId", "targetNodeId", "nodeIds", "entry",
];

function shortValue(value: unknown): string {
  if (typeof value === "string") return value.length > 24 ? `${value.slice(0, 24)}…` : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return `[${value.length}]`;
  if (asRecord(value)) {
    const title = asText((value as Record<string, unknown>).title);
    return title ? `{${title}}` : "{…}";
  }
  return "";
}

/** 单个 op 的一行摘要：kind + 白名单字段摘要。 */
export function describeOp(op: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const key of OP_DIGEST_KEYS) {
    const text = shortValue(op[key]);
    if (text) parts.push(`${key}=${text}`);
  }
  if (!parts.length) {
    for (const [key, value] of Object.entries(op)) {
      if (key === "kind") continue;
      const text = shortValue(value);
      if (text) parts.push(`${key}=${text}`);
      if (parts.length >= 3) break;
    }
  }
  return parts.join(" · ");
}

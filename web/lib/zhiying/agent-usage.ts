import type { AgentMessage } from "./agent-operation-model";

/** 会话累计用量（Y3-PR1）；null 表示该桶从未被服务商测量。 */
export type AgentUsageTotals = {
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheCreationTokens: number | null;
};

const full = new Intl.NumberFormat("zh-CN");
const compact = new Intl.NumberFormat("en", { notation: "compact" });

/** 未测量显示「—」；0 是真实测量值，照常显示。 */
export function formatToken(value: number | null | undefined, mode: "full" | "compact" = "full"): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return mode === "compact" ? compact.format(value) : full.format(value);
}

/** 从已加载消息汇总会话累计；一条用量都没有时返回 null（不伪造 0）。 */
export function sumAgentUsage(messages: AgentMessage[]): AgentUsageTotals | null {
  const totals: AgentUsageTotals = {
    inputTokens: null,
    outputTokens: null,
    cacheReadTokens: null,
    cacheCreationTokens: null,
  };
  let measured = false;
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    measured = add(totals, "inputTokens", message.tokenInput) || measured;
    measured = add(totals, "outputTokens", message.tokenOutput) || measured;
    measured = add(totals, "cacheReadTokens", message.cacheReadTokens) || measured;
    measured = add(totals, "cacheCreationTokens", message.cacheCreationTokens) || measured;
  }
  return measured ? totals : null;
}

function add(totals: AgentUsageTotals, key: keyof AgentUsageTotals, value: number | null | undefined): boolean {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  totals[key] = (totals[key] ?? 0) + value;
  return true;
}

import { describe, expect, test } from "vitest";
import { formatToken, sumAgentUsage } from "./agent-usage";
import type { AgentMessage } from "./agent-operation-model";

function message(role: "user" | "assistant", usage: Partial<AgentMessage> = {}): AgentMessage {
  return { id: `${role}-${Math.random()}`, role, text: "", ...usage };
}

describe("会话累计用量", () => {
  test("只汇总 assistant 消息；未上报的桶保持 null", () => {
    const totals = sumAgentUsage([
      message("user", { tokenInput: 999 }),
      message("assistant", { tokenInput: 100, tokenOutput: 20, cacheReadTokens: 80, cacheCreationTokens: null }),
      message("assistant", { tokenInput: 50, tokenOutput: 5, cacheReadTokens: null, cacheCreationTokens: null }),
    ]);
    expect(totals).toEqual({ inputTokens: 150, outputTokens: 25, cacheReadTokens: 80, cacheCreationTokens: null });
  });

  test("一条测量值都没有时返回 null（不伪造 0）", () => {
    expect(sumAgentUsage([message("assistant"), message("user")])).toBeNull();
  });

  test("未测量显示「—」，0 是真实测量值", () => {
    expect(formatToken(null)).toBe("—");
    expect(formatToken(0)).toBe("0");
    expect(formatToken(210344, "compact")).toBe("210K");
  });
});

import { describe, expect, test } from "vitest";
import { buildSpanRows, type AgentTraceSpan } from "./agent-trace";

function span(spanId: string, parentSpanId: string | null): AgentTraceSpan {
  return {
    spanId, parentSpanId, name: spanId, type: "agent", status: "OK", error: null,
    startMs: 0, endMs: 10, durationMs: 10, attributes: null, events: null, metrics: null,
  };
}

describe("buildSpanRows", () => {
  test("按 parentSpanId 装配缩进树（先序）", () => {
    const rows = buildSpanRows([span("root", null), span("child", "root"), span("grand", "child"), span("sibling", "root")]);
    expect(rows.map((r) => [r.span.spanId, r.depth])).toEqual([
      ["root", 0], ["child", 1], ["grand", 2], ["sibling", 1],
    ]);
  });

  test("孤儿（parent 不在集合）挂到根层级，环不死循环", () => {
    const rows = buildSpanRows([span("a", "missing"), span("b", "c"), span("c", "b")]);
    const ids = rows.map((r) => r.span.spanId);
    expect(ids).toContain("a");
    expect(ids).toEqual(expect.arrayContaining(["a", "b", "c"]));
    expect(rows.filter((r) => r.span.spanId === "b")[0].depth).toBe(0);
  });
});

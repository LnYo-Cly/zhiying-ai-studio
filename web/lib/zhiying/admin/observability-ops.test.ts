import { describe, expect, test } from "vitest";
import type { AgentTraceSpan } from "./agent-trace";
import { describeOp, opKindCounts, toolCallsFromSpans } from "./observability-ops";

function toolSpan(overrides: Partial<AgentTraceSpan> = {}): AgentTraceSpan {
  return {
    spanId: "s1",
    parentSpanId: null,
    name: "tool:workspace_propose_ops",
    type: "TOOL",
    status: "OK",
    error: null,
    startMs: 1,
    endMs: 2,
    durationMs: 1,
    attributes: null,
    events: null,
    metrics: null,
    ...overrides,
  };
}

describe("toolCallsFromSpans", () => {
  test("只取 TOOL span，解析 arguments/output JSON 字符串", () => {
    const spans: AgentTraceSpan[] = [
      toolSpan({ type: "MODEL", name: "model.request" }),
      toolSpan({
        attributes: {
          tool: "workspace_propose_ops",
          callId: "c1",
          arguments: JSON.stringify({
            summary: "剪两刀",
            ops: [
              { kind: "timeline.split", nodeId: "n1", atSeconds: 2 },
              { kind: "timeline.trim", nodeId: "n1", clipId: "c9", edge: "end", toSeconds: 5 },
            ],
          }),
          output: JSON.stringify({ ok: true, status: "approved_applied", opCount: 2 }),
        },
      }),
    ];
    const calls = toolCallsFromSpans(spans);
    expect(calls).toHaveLength(1);
    expect(calls[0].toolName).toBe("workspace_propose_ops");
    expect(calls[0].callId).toBe("c1");
    expect(calls[0].ops).toHaveLength(2);
    expect(calls[0].outcome).toBe("applied");
  });

  test("denied / error / 无 output 的 outcome 分层", () => {
    const spans: AgentTraceSpan[] = [
      toolSpan({
        spanId: "a",
        attributes: {
          tool: "workspace_propose_ops",
          arguments: "{}",
          output: JSON.stringify({ ok: false, status: "denied" }),
        },
      }),
      toolSpan({ spanId: "b", status: "ERROR", error: "boom", attributes: { tool: "list_models" } }),
      toolSpan({ spanId: "c", attributes: { tool: "workspace_get_summary" } }),
    ];
    const calls = toolCallsFromSpans(spans);
    expect(calls.map((c) => c.outcome)).toEqual(["denied", "error", "open"]);
  });

  test("approved output 携带宿主应用回执：opsSkipped/skippedKinds 持久可查", () => {
    const calls = toolCallsFromSpans([
      toolSpan({
        attributes: {
          tool: "workspace_propose_ops",
          arguments: JSON.stringify({ ops: [{ kind: "timeline.split" }] }),
          output: JSON.stringify({
            ok: true,
            status: "approved_applied",
            opsApplied: 1,
            opsSkipped: 1,
            skippedKinds: ["timeline.removeClips"],
          }),
        },
      }),
      toolSpan({
        spanId: "old",
        attributes: {
          tool: "workspace_propose_ops",
          arguments: "{}",
          output: JSON.stringify({ ok: true, status: "approved_applied" }),
        },
      }),
    ]);
    expect(calls[0].outcome).toBe("applied");
    expect(calls[0].opsApplied).toBe(1);
    expect(calls[0].opsSkipped).toBe(1);
    expect(calls[0].skippedKinds).toEqual(["timeline.removeClips"]);
    // 旧 trace（回执字段未落库前）保持 null/[]，不伪造 skipped。
    expect(calls[1].opsSkipped).toBeNull();
    expect(calls[1].skippedKinds).toEqual([]);
  });

  test("arguments 非合法 JSON 时 ops 为空、不炸", () => {
    const calls = toolCallsFromSpans([
      toolSpan({ attributes: { tool: "x", arguments: "not-json{" } }),
    ]);
    expect(calls[0].argumentsObj).toBeNull();
    expect(calls[0].ops).toEqual([]);
  });
});

describe("opKindCounts", () => {
  test("跨多次调用聚合 kind 计数并按次数降序", () => {
    const calls = toolCallsFromSpans([
      toolSpan({
        spanId: "a",
        attributes: {
          tool: "workspace_propose_ops",
          arguments: JSON.stringify({
            ops: [{ kind: "timeline.split" }, { kind: "add-node" }, { kind: "timeline.split" }],
          }),
        },
      }),
      toolSpan({
        spanId: "b",
        startMs: 2,
        attributes: {
          tool: "workspace_propose_ops",
          arguments: JSON.stringify({ ops: [{ kind: "add-node" }] }),
        },
      }),
    ]);
    expect(opKindCounts(calls)).toEqual([
      { kind: "add-node", count: 2 },
      { kind: "timeline.split", count: 2 },
    ]);
  });
});

describe("describeOp", () => {
  test("白名单字段摘要", () => {
    expect(
      describeOp({ kind: "timeline.trim", nodeId: "n1", clipId: "c9", edge: "end", toSeconds: 5 }),
    ).toBe("nodeId=n1 · clipId=c9 · edge=end · toSeconds=5");
  });
  test("未知字段兜底取前三个原始字段", () => {
    expect(describeOp({ kind: "x", foo: "bar" })).toBe("foo=bar");
  });
});

/** SSE 批生命周期事件只做提示与轮询启停，不参与最终状态判断（Y7-PR3 / 设计 §5.3）。 */

import { expect, test } from "vitest";

import { applyRunStreamEvent, initialRunStreamState, isStreamEndEvent } from "./run-stream-reducer";
import type { AgentSseEvent } from "./types";

function event(type: string, payload: Record<string, unknown>): AgentSseEvent {
  return { schemaVersion: 1, runId: "run_1", sessionId: "s1", type, ts: "2026-11-20T00:00:00Z", payload };
}

test("batch.submitted 记录 batchId 供看板启动轮询，但不结束流也不臆断状态", () => {
  const next = applyRunStreamEvent(initialRunStreamState, event("batch.submitted", {
    batchId: "batch_1",
    waitId: "wait_1",
    items: [{ index: 0, taskId: "gen_1", status: "queued" }],
  }));
  expect(next.batchHint).toEqual({ kind: "submitted", batchId: "batch_1" });
  expect(next.phase).toBe("idle");
  expect(isStreamEndEvent(event("batch.submitted", { batchId: "batch_1" }))).toBe(false);
});

test("batch.completed 只标记生命周期完成，终态仍以 GET /generation-batches 为准", () => {
  const started = applyRunStreamEvent(initialRunStreamState, event("batch.submitted", { batchId: "batch_1" }));
  const next = applyRunStreamEvent(started, event("batch.completed", {
    batchId: "batch_1",
    summary: { requested: 2, approved: 2, succeeded: 1, failed: 1, cancelled: 0 },
  }));
  expect(next.batchHint).toEqual({ kind: "completed", batchId: "batch_1" });
  expect(next.phase).toBe("idle");
});

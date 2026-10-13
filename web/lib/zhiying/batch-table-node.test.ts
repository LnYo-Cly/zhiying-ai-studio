import assert from "node:assert/strict";
import { describe, test } from "vitest";

import type { WorkflowNode } from "./workflow-types";
import {
  addBatchTableRow,
  applyBatchIntent,
  cancelBatchRun,
  createBatchTableData,
  normalizeBatchTableData,
  normalizeConcurrency,
  promoteQueuedRows,
  readBatchTable,
  resolveBatchRow,
  retryBatchRows,
  retryFailedRows,
  serializeBatchTable,
  startBatchRun,
  summarizeBatch,
  updateBatchTableRow,
  type BatchTableData,
  type BatchTableRow,
} from "./batch-table-node";

function row(id: string, init: Partial<BatchTableRow> = {}): BatchTableRow {
  return { id, enabled: true, prompt: "", cells: {}, status: "idle", ...init };
}

function table(rows: BatchTableRow[], concurrency = 3): BatchTableData {
  return { columns: [], rows, concurrency };
}

function statuses(data: BatchTableData): Record<string, string> {
  return Object.fromEntries(data.rows.map((r) => [r.id, r.status]));
}

describe("状态归约", () => {
  test("运行全部：启用且未在途的行全部入队并按并发晋升，停用行不动", () => {
    const data = table([
      row("a"), row("b", { status: "failed", error: "x" }), row("c", { status: "succeeded" }),
      row("d", { enabled: false }), row("e", { status: "running" }),
    ], 2);
    const next = startBatchRun(data);
    // e 已占一个 running 名额：只剩 1 个空位，a 晋升，b/c 留在 queued
    assert.deepEqual(statuses(next), { a: "running", b: "queued", c: "queued", d: "idle", e: "running" });
    // 入队即清错：重跑行不再背旧错误
    assert.equal(next.rows[1].error, undefined);
  });

  test("resolveBatchRow：仅 running 可落终态；成功写输出清错，失败写错", () => {
    const running = table([row("a", { status: "running" }), row("b", { status: "queued" })]);
    const done = resolveBatchRow(running, "a", { status: "succeeded", output: { kind: "image", url: "u://1" } });
    assert.equal(done.rows[0].status, "succeeded");
    assert.equal(done.rows[0].output?.url, "u://1");
    const failed = resolveBatchRow(table([row("a", { status: "running" })]), "a", { status: "failed", error: "boom" });
    assert.equal(failed.rows[0].status, "failed");
    assert.equal(failed.rows[0].error, "boom");
    // 非 running 行的迟到回执是 no-op（idle 行不被失败回执污染）
    const late = resolveBatchRow(table([row("a")]), "a", { status: "failed", error: "late" });
    assert.equal(late.rows[0].status, "idle");
    assert.equal(late.rows[0].error, undefined);
  });

  test("结构性编辑不改状态字段；加行默认 idle+enabled", () => {
    const data = addBatchTableRow(createBatchTableData(), { id: "r1", prompt: "p" });
    assert.deepEqual(statuses(data), { r1: "idle" });
    const patched = updateBatchTableRow(data, "r1", { prompt: "p2", enabled: false });
    assert.equal(patched.rows[0].prompt, "p2");
    assert.equal(patched.rows[0].enabled, false);
  });
});

describe("并发上限", () => {
  test("startBatchRun 只在上限内晋升 running，其余留 queued；释放一个补一个", () => {
    const data = table([row("a"), row("b"), row("c"), row("d"), row("e")], 2);
    let next = startBatchRun(data);
    assert.deepEqual(statuses(next), { a: "running", b: "running", c: "queued", d: "queued", e: "queued" });
    next = resolveBatchRow(next, "a", { status: "failed", error: "x" });
    assert.deepEqual(statuses(next), { a: "failed", b: "running", c: "running", d: "queued", e: "queued" });
  });

  test("promoteQueuedRows 按行序晋升且不超上限", () => {
    const data = table([row("a", { status: "queued" }), row("b", { status: "queued" }), row("c", { status: "running" })], 1);
    const next = promoteQueuedRows(data);
    assert.deepEqual(statuses(next), { a: "queued", b: "queued", c: "running" });
  });

  test("normalizeConcurrency：非法值回落默认，0/负数/小数被钳到 >=1 整数", () => {
    assert.equal(normalizeConcurrency(0), 1);
    assert.equal(normalizeConcurrency(-2), 1);
    assert.equal(normalizeConcurrency(2.9), 2);
    assert.equal(normalizeConcurrency(Number.NaN), 3);
    assert.equal(normalizeConcurrency(undefined), 3);
  });
});

describe("仅重试失败项", () => {
  test("只拾取启用且 failed 的行；succeeded/idle/停用失败行全部不动", () => {
    const data = table([
      row("ok", { status: "succeeded" }), row("f1", { status: "failed", error: "e1" }),
      row("wait"), row("f2", { status: "failed", enabled: false }), row("hot", { status: "running" }),
    ]);
    const next = retryFailedRows(data);
    assert.deepEqual(statuses(next), { ok: "succeeded", f1: "running", wait: "idle", f2: "failed", hot: "running" });
  });

  test("retryBatchRows 单行重跑：idle/failed 可入队，running/succeeded 行保持", () => {
    const data = table([
      row("a"), row("b", { status: "failed", error: "e" }),
      row("c", { status: "succeeded" }), row("d", { status: "running" }),
    ], 4);
    const next = retryBatchRows(data, ["a", "b", "c", "d"]);
    assert.deepEqual(statuses(next), { a: "running", b: "running", c: "succeeded", d: "running" });
  });
});

describe("取消批次", () => {
  test("queued/running 落回 idle，终态行不动；迟到回执被丢弃", () => {
    const data = table([
      row("a", { status: "running", submissionId: "s1" }), row("b", { status: "queued" }),
      row("c", { status: "succeeded" }), row("d", { status: "failed", error: "keep" }),
    ]);
    const next = cancelBatchRun(data);
    assert.deepEqual(statuses(next), { a: "idle", b: "idle", c: "succeeded", d: "failed" });
    // 取消不是失败：已有 error 不被覆盖
    assert.equal(next.rows[3].error, "keep");
    // 已取消行的迟到 resolve 是 no-op（防复活）
    const late = resolveBatchRow(next, "a", { status: "succeeded", output: { url: "u" } });
    assert.equal(late.rows[0].status, "idle");
    assert.equal(late.rows[0].output, undefined);
  });

  test("空跑批次取消是 no-op", () => {
    const data = table([row("a")]);
    assert.deepEqual(statuses(cancelBatchRun(data)), { a: "idle" });
  });
});

describe("applyBatchIntent 事件归约", () => {
  test("update → 规范化写回（脏数据走 normalize）", () => {
    const next = applyBatchIntent(table([row("a")]), {
      type: "update",
      data: { rows: [{ id: "r1", status: "bogus", prompt: "p" }, 42], concurrency: -1 } as unknown as BatchTableData,
    });
    assert.equal(next.rows.length, 1);
    assert.equal(next.rows[0].status, "idle");
    assert.equal(next.concurrency, 1);
  });

  test("run 无 rowIds → 运行全部；有 rowIds → 仅 idle/failed 行入队（succeeded 不重跑）", () => {
    const data = table([
      row("ok", { status: "succeeded" }), row("f", { status: "failed", error: "e" }), row("hot", { status: "running" }),
    ]);
    const runAll = applyBatchIntent(data, { type: "run" });
    // ok 重跑是「运行全部」语义（runnable 含已完成行）；hot 已在途不动；并发 3 全晋升
    assert.deepEqual(statuses(runAll), { ok: "running", f: "running", hot: "running" });
    const retry = applyBatchIntent(data, { type: "run", rowIds: ["ok", "f", "hot"] });
    assert.deepEqual(statuses(retry), { ok: "succeeded", f: "running", hot: "running" });
  });

  test("cancel → queued/running 落回 idle，终态行保留", () => {
    const data = table([
      row("a", { status: "running", submissionId: "s1" }), row("b", { status: "queued" }),
      row("c", { status: "succeeded" }), row("d", { status: "failed" }),
    ]);
    const next = applyBatchIntent(data, { type: "cancel" });
    assert.deepEqual(statuses(next), { a: "idle", b: "idle", c: "succeeded", d: "failed" });
  });
});

describe("outputNodeId 持久化", () => {
  test("normalize/serialize 往返保留行回指载体", () => {
    const data = table([row("a", { outputNodeId: "node_carrier1", submissionId: "sub_1" })]);
    const roundTripped = normalizeBatchTableData(serializeBatchTable(data));
    assert.equal(roundTripped.rows[0].outputNodeId, "node_carrier1");
    assert.equal(roundTripped.rows[0].submissionId, "sub_1");
    // 非字符串 outputNodeId 被丢弃
    const dirty = normalizeBatchTableData({ rows: [{ id: "a", outputNodeId: 42 }] });
    assert.equal(dirty.rows[0].outputNodeId, undefined);
  });
});

describe("readBatchTable 与进度汇总", () => {
  test("非 batch-table / 脏数据回落空表；合法 payload 原样读出", () => {
    const bare = { id: "node_1" as WorkflowNode["id"], kind: "batch-table", title: "", box: { x: 0, y: 0, width: 1, height: 1 } } as WorkflowNode;
    assert.deepEqual(readBatchTable(bare), { columns: [], rows: [], concurrency: 3 });
    const dirty = { ...bare, content: { kind: "batch-table" as const, data: { rows: [{ id: "r", status: "bogus" }, 42], concurrency: -1 } } } as WorkflowNode;
    const read = readBatchTable(dirty);
    assert.equal(read.rows.length, 1);
    assert.equal(read.rows[0].status, "idle");
    assert.equal(read.concurrency, 1);
  });

  test("summarizeBatch：done/active/runnable 与各态计数一致", () => {
    const data = table([
      row("a", { status: "running" }), row("b", { status: "queued" }),
      row("c", { status: "failed" }), row("d", { status: "succeeded", enabled: false }),
    ]);
    const summary = summarizeBatch(data);
    assert.deepEqual(
      { total: summary.total, enabled: summary.enabled, done: summary.done, active: summary.active, runnable: summary.runnable },
      { total: 4, enabled: 3, done: 1, active: true, runnable: 1 },
    );
    assert.equal(summary.failed, 1);
    assert.equal(summary.queued, 1);
  });
});

import assert from "node:assert/strict";
import { test } from "vitest";

import { createShotQueue, type ShotQueueTask } from "./use-shot-queue";

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const task = (shotId: string, kind: "image" | "video" | "audio" = "image"): ShotQueueTask =>
  ({ scriptNodeId: "node_script", sceneId: "sc_1", shotId, kind });

test("audio 与 image 共享并发上限 2（G2）", async () => {
  const gates: Record<string, ReturnType<typeof deferred>> = {};
  const engine = createShotQueue((t) => { gates[t.shotId] = deferred(); return gates[t.shotId].promise; });
  engine.enqueue([task("a1", "audio"), task("i1"), task("a2")]);
  assert.deepEqual(engine.snapshot().running, ["a1", "i1"]);
  assert.deepEqual(engine.snapshot().pending, ["a2"]);
  gates.a1.resolve();
  await tick();
  assert.deepEqual(engine.snapshot().running, ["i1", "a2"]);
  gates.i1.resolve();
  gates.a2.resolve();
  await tick();
  assert.deepEqual(engine.snapshot(), { pending: [], running: [], failed: [] });
});

test("image 并发上限 2：第三个任务等首个完成再启动", async () => {
  const gates: Record<string, ReturnType<typeof deferred>> = {};
  const engine = createShotQueue((t) => { gates[t.shotId] = deferred(); return gates[t.shotId].promise; }, { maxImage: 2 });
  engine.enqueue([task("a"), task("b"), task("c")]);
  assert.deepEqual(engine.snapshot().running, ["a", "b"]);
  assert.deepEqual(engine.snapshot().pending, ["c"]);
  gates.a.resolve();
  await tick();
  assert.deepEqual(engine.snapshot().running, ["b", "c"]);
  gates.b.resolve();
  gates.c.resolve();
  await tick();
  assert.deepEqual(engine.snapshot(), { pending: [], running: [], failed: [] });
});

test("video 并发 1：串行推进", async () => {
  const gates: Record<string, ReturnType<typeof deferred>> = {};
  const engine = createShotQueue((t) => { gates[t.shotId] = deferred(); return gates[t.shotId].promise; });
  engine.enqueue([task("v1", "video"), task("v2", "video")]);
  assert.deepEqual(engine.snapshot().running, ["v1"]);
  assert.deepEqual(engine.snapshot().pending, ["v2"]);
  gates.v1.resolve();
  await tick();
  assert.deepEqual(engine.snapshot().running, ["v2"]);
  gates.v2.resolve();
  await tick();
  assert.deepEqual(engine.snapshot(), { pending: [], running: [], failed: [] });
});

test("失败跳过：任务 reject 标 failed，后续任务继续", async () => {
  const gates: Record<string, ReturnType<typeof deferred>> = {};
  const engine = createShotQueue((t) => { gates[t.shotId] = deferred(); return gates[t.shotId].promise; });
  engine.enqueue([task("a"), task("b")]);
  gates.a.reject(new Error("生成失败"));
  await tick();
  assert.deepEqual(engine.snapshot().failed, ["a"]);
  assert.deepEqual(engine.snapshot().running, ["b"]);
  gates.b.resolve();
  await tick();
  assert.deepEqual(engine.snapshot().failed, ["a"]);
  assert.deepEqual(engine.snapshot().running, []);
});

test("cancel：清空排队，不打断进行中", async () => {
  const gates: Record<string, ReturnType<typeof deferred>> = {};
  const engine = createShotQueue((t) => { gates[t.shotId] = deferred(); return gates[t.shotId].promise; }, { maxImage: 1 });
  engine.enqueue([task("a"), task("b"), task("c")]);
  engine.cancel();
  assert.deepEqual(engine.snapshot().pending, []);
  assert.deepEqual(engine.snapshot().running, ["a"]);
  gates.a.resolve();
  await tick();
  assert.deepEqual(engine.snapshot(), { pending: [], running: [], failed: [] });
});

test("retry：失败任务重新入队启动", async () => {
  const gates: Record<string, ReturnType<typeof deferred>> = {};
  const engine = createShotQueue((t) => { gates[t.shotId] = deferred(); return gates[t.shotId].promise; }, { maxImage: 1 });
  engine.enqueue([task("a")]);
  gates.a.reject(new Error("boom"));
  await tick();
  assert.deepEqual(engine.snapshot().failed, ["a"]);
  engine.retry("a");
  assert.deepEqual(engine.snapshot().running, ["a"]);
  gates.a.resolve(); // retry 的 run 已创建新 deferred
  await tick();
  assert.deepEqual(engine.snapshot(), { pending: [], running: [], failed: [] });
});

test("重复入队去重：进行中/排队中的同镜不双跑", async () => {
  const runs: string[] = [];
  const gate = deferred();
  let first = true;
  const engine = createShotQueue(async (t) => { runs.push(t.shotId); if (first) { first = false; await gate.promise; } });
  engine.enqueue([task("a")]);
  engine.enqueue([task("a")]);
  assert.deepEqual(engine.snapshot().running, ["a"]);
  assert.deepEqual(engine.snapshot().pending, []);
  gate.resolve();
  await tick();
  assert.equal(runs.filter((id) => id === "a").length, 1);
});

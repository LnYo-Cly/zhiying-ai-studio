/** @vitest-environment jsdom */

/**
 * 画布协作 WS 客户端（CollabClient）回归。此前函数覆盖 0%。
 *
 * 覆盖：连接与握手、消息解析容错、发送门槛与序号、断线指数退避重连、
 * 重连后的 sync 补发、重试耗尽回落、以及 close() 后不再重连。
 */

import assert from "node:assert/strict";
import { afterEach, beforeEach, test, vi } from "vitest";

import { CollabClient } from "./collab-client";

class FakeSocket {
  static instances: FakeSocket[] = [];
  static readonly OPEN = 1;
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, Array<() => void>>();

  constructor(public url: string) { FakeSocket.instances.push(this); }
  send(data: string) { this.sent.push(data); }
  close() { this.readyState = 3; }
  addEventListener(type: string, handler: () => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), handler]);
  }
  // ---- 测试驱动 ----
  open() { this.readyState = 1; this.onopen?.(); for (const fn of this.listeners.get("open") ?? []) fn(); }
  message(data: string) { this.onmessage?.({ data }); }
  drop() { this.readyState = 3; this.onclose?.(); }
}

const sockets = () => FakeSocket.instances;
const last = () => FakeSocket.instances.at(-1)!;

beforeEach(() => {
  FakeSocket.instances = [];
  Object.assign(globalThis, { WebSocket: FakeSocket });
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function makeClient(overrides: Partial<{ onMessage: (m: unknown) => void; onClosed: (p: boolean) => void; onOpen: () => void }> = {}) {
  const messages: unknown[] = [];
  const closed: boolean[] = [];
  let opens = 0;
  const client = new CollabClient("wss://example.test/collab?token=t", {
    onMessage: overrides.onMessage ?? ((message) => messages.push(message)),
    onClosed: overrides.onClosed ?? ((permanent) => closed.push(permanent)),
    onOpen: overrides.onOpen ?? (() => { opens += 1; }),
  });
  return { client, messages, closed, opens: () => opens };
}

// ---------- 连接与握手 ----------

test("connect 建立连接并回调 onOpen", () => {
  const { client, opens } = makeClient();
  client.connect();
  assert.equal(sockets().length, 1);
  assert.equal(last().url, "wss://example.test/collab?token=t");
  last().open();
  assert.equal(opens(), 1);
});

test("重复 connect 不重复建连", () => {
  const { client } = makeClient();
  client.connect();
  client.connect();
  assert.equal(sockets().length, 1);
});

test("connected 反映底层 socket 状态", () => {
  const { client } = makeClient();
  assert.equal(client.connected, false);
  client.connect();
  assert.equal(client.connected, false, "尚未 open");
  last().open();
  assert.equal(client.connected, true);
  last().drop();
  assert.equal(client.connected, false);
});

// ---------- 消息 ----------

test("收到消息透传；非法 JSON 静默忽略不抛错", () => {
  const { client, messages } = makeClient();
  client.connect();
  last().open();
  last().message(JSON.stringify({ type: "presence", actorId: "usr_b", state: { x: 1 } }));
  last().message("{ 不是 JSON");
  assert.equal(messages.length, 1, "非法 JSON 不应透传");
  assert.deepEqual(messages[0], { type: "presence", actorId: "usr_b", state: { x: 1 } });
});

// ---------- 发送门槛与序号 ----------

test("sendOps 空数组不发；非 OPEN 不发", () => {
  const { client } = makeClient();
  client.connect();
  client.sendOps([]);
  assert.equal(last().sent.length, 0, "空数组不应发送");
  client.sendOps([{ kind: "noop" } as never]);
  assert.equal(last().sent.length, 0, "未 OPEN 不应发送");
});

test("sendOps 在 OPEN 时递增 clientSeq", () => {
  const { client } = makeClient();
  client.connect();
  last().open();
  client.sendOps([{ kind: "a" } as never]);
  client.sendOps([{ kind: "b" } as never]);
  assert.deepEqual(last().sent.map((raw) => JSON.parse(raw)), [
    { type: "op", clientSeq: 1, ops: [{ kind: "a" }] },
    { type: "op", clientSeq: 2, ops: [{ kind: "b" }] },
  ]);
});

test("sendPresence 仅在 OPEN 时发送", () => {
  const { client } = makeClient();
  client.connect();
  client.sendPresence({ x: 1 });
  assert.equal(last().sent.length, 0);
  last().open();
  client.sendPresence({ x: 1 });
  assert.deepEqual(JSON.parse(last().sent[0]!), { type: "presence", state: { x: 1 } });
});

// ---------- 重连 ----------

test("断线后按指数退避重连，并在重连 open 时补发 sync", () => {
  const { client } = makeClient();
  client.connect();
  last().open();
  // 记录一次 seq，验证 sync 会带上它
  last().message(JSON.stringify({ type: "ops", seq: 7, actorId: "usr_b", ts: 1, ops: [] }));
  last().drop();

  assert.equal(sockets().length, 1, "不应立即重连");
  vi.advanceTimersByTime(999);
  assert.equal(sockets().length, 1, "1s 前不应重连");
  vi.advanceTimersByTime(1);
  assert.equal(sockets().length, 2, "1s 后应重连");

  last().open();
  assert.deepEqual(JSON.parse(last().sent.at(-1)!), { type: "sync", lastSeq: 7 });
});

test("连续失败按 2 的幂退避（1s/2s/4s）", () => {
  const { client } = makeClient();
  client.connect();
  last().open();
  last().drop();
  vi.advanceTimersByTime(1000);
  assert.equal(sockets().length, 2);
  last().drop();
  vi.advanceTimersByTime(1000);
  assert.equal(sockets().length, 2, "第二次应等 2s");
  vi.advanceTimersByTime(1000);
  assert.equal(sockets().length, 3, "2s 后重连");
  last().drop();
  vi.advanceTimersByTime(4000);
  assert.equal(sockets().length, 4, "第三次应等 4s");
});

test("重试耗尽后回调 onClosed(true) 且不再重连", () => {
  const { client, closed } = makeClient();
  client.connect();
  last().open();
  for (let i = 0; i < 8; i += 1) {
    last().drop();
    vi.advanceTimersByTime(30_000);
  }
  last().drop();
  vi.advanceTimersByTime(60_000);
  assert.deepEqual(closed, [true]);
  const before = sockets().length;
  vi.advanceTimersByTime(60_000);
  assert.equal(sockets().length, before, "耗尽后不应再建连");
});

test("close() 清理定时器且之后不再重连", () => {
  const { client, closed } = makeClient();
  client.connect();
  last().open();
  last().drop();
  client.close();
  vi.advanceTimersByTime(60_000);
  assert.equal(sockets().length, 1, "close 后不应重连");
  assert.deepEqual(closed, [], "主动关闭不应报 permanent 失败");
  client.connect();
  assert.equal(sockets().length, 1, "close 后 connect 应被忽略");
});

/** @vitest-environment jsdom */

/**
 * 协作同步（useCollabSync）回归。
 *
 * 这条缺陷此前完全没有测试——本文件补上「同用户跨连接」这一维度：
 * 服务端已按连接排除发送者（CollabRoom#handleOps 用 broadcastExcept，与 presence 同规则），
 * 因此客户端收到的 ops/presence 必然来自别的连接，**包括同一用户的另一个标签页**，
 * 必须应用/展示。曾经按 `actorId === user.userId` 过滤「自己的回声」，
 * 会把同账号的其它标签页一起丢掉，导致多标签页不同步。
 */

import assert from "node:assert/strict";
import { act, useCallback } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, test, vi } from "vitest";

import { createEmptyWorkflow } from "@/lib/zhiying/workflow-node-factory";
import type { WorkflowDocument } from "@/lib/zhiying/workflow-types";
import { createDefaultWorldbook, type WorldbookDocument } from "@/lib/zhiying/worldbook-model";

const ME = "usr_me";

// 捕获 hook 建出来的 client，便于向它推消息
const clients: Array<{ handlers: { onMessage: (m: unknown) => void; onOpen: () => void; onClosed: (p: boolean) => void } }> = [];

vi.mock("@/components/auth/require-auth", () => ({
  useOptionalAuthUser: () => ({ userId: ME, email: "me@example.test", displayName: "我" }),
}));
vi.mock("@/lib/auth/auth-client", () => ({ getAccessToken: () => "tok" }));
vi.mock("@/lib/zhiying/collab/collab-client", () => ({
  CollabClient: class {
    handlers: { onMessage: (m: unknown) => void; onOpen: () => void; onClosed: (p: boolean) => void };
    constructor(_url: string, handlers: { onMessage: (m: unknown) => void; onOpen: () => void; onClosed: (p: boolean) => void }) {
      this.handlers = handlers;
      clients.push(this);
    }
    connect() { this.handlers.onOpen(); }
    close() {}
    sendOps() {}
    sendPresence() {}
  },
}));

const { useCollabSync } = await import("./use-collab-sync");

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
  clients.length = 0;
});

beforeEach(() => {
  clients.length = 0;
});

type Hook = ReturnType<typeof useCollabSync>;

function mount() {
  const workflow = createEmptyWorkflow();
  const worldbook: WorldbookDocument = createDefaultWorldbook("prj_1");
  let latest: Hook | null = null;
  let current: WorkflowDocument = workflow;

  function Probe() {
    // 必须稳定引用：否则 hook 的 effect 每次渲染都重建连接，旧闭包 disposed=true 会吞掉消息。
    const setWorkflowStable = useCallback((updater: (c: WorkflowDocument) => WorkflowDocument) => {
      current = updater(current);
    }, []);
    const setWorldbookStable = useCallback(() => {}, []);
    latest = useCollabSync({
      projectId: "prj_1",
      workflow: current,
      worldbook,
      setWorkflow: setWorkflowStable,
      setWorldbook: setWorldbookStable,
    });
    return null;
  }

  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Probe />));
  hosts.push({ host, root });
  return {
    get hook() { return latest!; },
    get workflow() { return current; },
  };
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 120)); });

test("建连后 collabActive 为真", () => {
  const h = mount();
  assert.equal(h.hook.collabActive, true);
});

test("同一用户、另一连接的 ops 必须被应用（多标签页同步）", async () => {
  const h = mount();
  const nodeId = "node_x";
  act(() => {
    clients[0]!.handlers.onMessage({
      type: "ops",
      seq: 5,
      actorId: ME, // 同一用户——正是曾经被当成「自己的回声」丢掉的情形
      ts: Date.now(),
      ops: [{ op: "node-create", node: { id: nodeId, kind: "text", box: { x: 10, y: 20, width: 200, height: 100 }, content: {} } }],
    });
  });
  await flush();
  const ids = h.workflow.nodes.map((n) => n.id);
  assert.ok(ids.includes(nodeId), `同用户另一连接的节点应被应用，实际 nodes=${ids.join(",")}`);
});

test("presence 不再按 actorId 过滤：同用户另一标签页可见", async () => {
  const h = mount();
  act(() => {
    clients[0]!.handlers.onMessage({
      type: "presence",
      actorId: ME, // 同一用户
      state: { tabId: "t_other", name: "我（另一个标签页）", cursor: null, selectedNodeIds: [], camera: null },
    });
  });
  await flush();
  assert.equal(h.hook.remotePresences.size, 1, "同用户另一标签页的 presence 应被记录");
  assert.ok(h.hook.remotePresences.has("t_other"));
});

test("不同用户的 ops 与 presence 仍然生效（不回归）", async () => {
  const h = mount();
  act(() => {
    clients[0]!.handlers.onMessage({
      type: "ops", seq: 6, actorId: "usr_other", ts: Date.now(),
      ops: [{ op: "node-create", node: { id: "node_other", kind: "text", box: { x: 0, y: 0, width: 200, height: 100 }, content: {} } }],
    });
    clients[0]!.handlers.onMessage({
      type: "presence", actorId: "usr_other",
      state: { tabId: "t_other_user", name: "别人", cursor: null, selectedNodeIds: [], camera: null },
    });
  });
  await flush();
  assert.ok(h.workflow.nodes.some((n) => n.id === "node_other"));
  assert.ok(h.hook.remotePresences.has("t_other_user"));
});

test("无 tabId 的 presence 被忽略（保持既有约定）", async () => {
  const h = mount();
  act(() => {
    clients[0]!.handlers.onMessage({ type: "presence", actorId: "usr_other", state: { name: "无 tabId" } });
  });
  await flush();
  assert.equal(h.hook.remotePresences.size, 0);
});

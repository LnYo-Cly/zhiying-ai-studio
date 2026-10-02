import assert from "node:assert/strict";
import { test } from "vitest";

import {
  AGENT_SNAPSHOT_MAX_ENTRIES,
  appendAgentSnapshot,
  clearAgentSnapshots,
  loadAgentSnapshots,
  type AgentSnapshotRecord,
} from "./agent-snapshot-store";
import { attachSnapshotsToMessages } from "@/components/create/hooks/agent-session-history";
import type { AgentMessage } from "./agent-operation-model";
import type { WorkflowDocument } from "./workflow-model";
import type { WorldbookDocument } from "./worldbook-model";

function memStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    key: () => null, clear: () => data.clear(), length: 0,
  } as unknown as Storage;
}

const workflow = (id: string): WorkflowDocument => ({
  schemaVersion: 1, projectId: "p1", title: "t", prompt: "", updatedAt: "2026-10-02T00:00:00.000Z",
  nodes: [{ id }], edges: [],
} as unknown as WorkflowDocument);
const worldbook: WorldbookDocument = { schemaVersion: 1, projectId: "p1", tone: "", style: "", hardRules: [], entries: [], updatedAt: "" } as unknown as WorldbookDocument;

const record = (callId: string): AgentSnapshotRecord => ({
  callId, createdAt: "2026-10-02T00:00:00.000Z",
  before: { workflow: workflow(`before_${callId}`), worldbook },
  after: { workflow: workflow(`after_${callId}`), worldbook },
});

test("快照存取往返：append 后 load 逐字段一致", () => {
  const storage = memStorage();
  assert.ok(appendAgentSnapshot(storage, "s1", record("call_1")));
  const loaded = loadAgentSnapshots(storage, "s1");
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].callId, "call_1");
  assert.deepEqual(loaded[0].before.workflow.nodes, [{ id: "before_call_1" }]);
  assert.deepEqual(loaded[0].after.workflow.nodes, [{ id: "after_call_1" }]);
});

test("坏数据降级为空：JSON 损坏/schema 不符均返回 [] 且清键", () => {
  const storage = memStorage();
  storage.setItem("zhiying.agent.snapshots.v1.s1", "{oops");
  assert.deepEqual(loadAgentSnapshots(storage, "s1"), []);
  assert.equal(storage.getItem("zhiying.agent.snapshots.v1.s1"), null);
  storage.setItem("zhiying.agent.snapshots.v1.s1", JSON.stringify({ version: 1, items: [{ callId: 1 }] }));
  assert.deepEqual(loadAgentSnapshots(storage, "s1"), []);
});

test("无 storage / 空 sessionId：SSR 与缺态安全返回 []", () => {
  assert.deepEqual(loadAgentSnapshots(null, "s1"), []);
  assert.deepEqual(loadAgentSnapshots(undefined, "s1"), []);
  assert.equal(appendAgentSnapshot(null, "s1", record("c")), false);
});

test("条数上限：超过 MAX_ENTRIES 逐出最旧", () => {
  const storage = memStorage();
  for (let index = 0; index < AGENT_SNAPSHOT_MAX_ENTRIES + 3; index += 1) appendAgentSnapshot(storage, "s1", record(`c${index}`));
  const loaded = loadAgentSnapshots(storage, "s1");
  assert.equal(loaded.length, AGENT_SNAPSHOT_MAX_ENTRIES);
  assert.equal(loaded[0].callId, "c3");
});

test("同 callId 去重：重复 append 覆盖不堆积", () => {
  const storage = memStorage();
  appendAgentSnapshot(storage, "s1", record("same"));
  appendAgentSnapshot(storage, "s1", record("same"));
  assert.equal(loadAgentSnapshots(storage, "s1").length, 1);
});

test("clearAgentSnapshots 清空该会话键", () => {
  const storage = memStorage();
  appendAgentSnapshot(storage, "s1", record("c"));
  clearAgentSnapshots(storage, "s1");
  assert.deepEqual(loadAgentSnapshots(storage, "s1"), []);
});

test("水合回挂：服务端消息 tool part 的 callId 命中时 attach 快照", () => {
  const records = [record("call_abc")];
  const messages: AgentMessage[] = [
    { id: "m1", role: "user", text: "建个节点" },
    { id: "m2", role: "assistant", text: "", parts: [{ type: "tool", toolName: "workspace_propose_ops", callId: "call_abc", state: "finished" }] },
    { id: "m3", role: "assistant", text: "无关消息" },
  ];
  const attached = attachSnapshotsToMessages(messages, records);
  assert.equal(attached[0].snapshot, undefined);
  assert.equal(attached[1].snapshot?.callId, "call_abc");
  assert.deepEqual(attached[1].snapshot?.after.workflow.nodes, [{ id: "after_call_abc" }]);
  assert.equal(attached[2].snapshot, undefined);
});

test("水合回挂：无命中记录时消息原样返回", () => {
  const messages: AgentMessage[] = [{ id: "m1", role: "assistant", text: "", parts: [{ type: "tool", toolName: "x", callId: "nope", state: "finished" }] }];
  assert.equal(attachSnapshotsToMessages(messages, [])[0].snapshot, undefined);
  assert.equal(attachSnapshotsToMessages(messages, [record("other")])[0].snapshot, undefined);
});

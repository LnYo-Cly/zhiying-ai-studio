import assert from "node:assert/strict";
import { test } from "vitest";

import type { WorldbookEntry } from "@/lib/zhiying/worldbook-model";
import { workspaceSnapshotPayload, worldbookSnapshotEntries } from "./agent-session-history";

const workflow = {
  title: "雨夜追查",
  prompt: "开场提示",
  nodes: [{ id: "n1", kind: "script", title: "第一幕", status: "draft" }],
  edges: [],
};

function entry(overrides: Partial<WorldbookEntry> = {}): WorldbookEntry {
  return {
    id: "world_character_linch", kind: "character", title: "林澈",
    summary: "冷静的年轻调查员。", details: "黑色短发、偏瘦高。", tags: ["主角"],
    hard: true, updatedAt: "2026-08-25T00:00:00.000Z", ...overrides,
  };
}

test("workspaceSnapshotPayload：带上世界书条目（id/kind/title/summary/details/tags）", () => {
  const payload = workspaceSnapshotPayload(workflow, null, { entries: [entry()] });
  assert.equal(payload.worldbookEntryCount, 1);
  assert.deepEqual(payload.worldbookEntries, [{
    id: "world_character_linch", kind: "character", title: "林澈",
    summary: "冷静的年轻调查员。", details: "黑色短发、偏瘦高。", tags: ["主角"],
  }]);
});

test("workspaceSnapshotPayload：条目超 20 截断并保留总数，details 超 200 字截断", () => {
  const entries = Array.from({ length: 25 }, (_, index) => entry({ id: "w" + index, title: "条目" + index, details: "细".repeat(300) }));
  const payload = workspaceSnapshotPayload(workflow, null, { entries });
  assert.equal(payload.worldbookEntryCount, 25);
  assert.equal(payload.worldbookEntries.length, 20);
  assert.ok(payload.worldbookEntries[0].details.length <= 201);
  assert.ok(payload.worldbookEntries[0].details.endsWith("…"));
});

test("workspaceSnapshotPayload：无世界书时字段为空而非缺省", () => {
  const payload = workspaceSnapshotPayload(workflow, "n1");
  assert.equal(payload.worldbookEntryCount, 0);
  assert.deepEqual(payload.worldbookEntries, []);
  assert.deepEqual(worldbookSnapshotEntries(undefined), []);
});

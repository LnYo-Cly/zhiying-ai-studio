import assert from "node:assert/strict";
import { test } from "vitest";

import {
  buildOpeningInstruction,
  deriveEpisodePlan,
  isOpeningCanvas,
  openingSendContext,
  withOpeningMarker,
} from "./opening-plan-prompt";
import type { WorkflowNode } from "./workflow-types";

function scriptNode(content: unknown): WorkflowNode {
  return { id: "n1", kind: "script", title: "EP2", content } as unknown as WorkflowNode;
}

function shot(id: string, media: boolean) {
  return {
    id, number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
    visual: "v", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [],
    ...(media ? { firstFrameNodeId: "media_1" } : {}),
  };
}

test("opening detection and marker are empty-canvas only", () => {
  assert.equal(isOpeningCanvas({ nodes: [] }), true);
  assert.equal(isOpeningCanvas({ nodes: [1] }), false);
  assert.deepEqual(withOpeningMarker({ a: 1 }), { a: 1, opening: true });
});

test("opening send context prefixes instruction and marks snapshot on empty canvas", () => {
  const send = openingSendContext({ nodes: [] }, "  my show ", "开始第2集", { nodeCount: 0 });
  assert.equal(send.opening, true);
  assert.equal(send.snapshot.opening, true);
  assert.match(send.text, /\[host: opening turn.*my show.*\]/);
  assert.match(send.text, /episode\{index,title\}/);
  assert.ok(send.text.endsWith("开始第2集"));

  const normal = openingSendContext({ nodes: [1] }, "x", "hi", { nodeCount: 1 });
  assert.deepEqual(normal, { text: "hi", snapshot: { nodeCount: 1 }, opening: false });
});

test("opening instruction stays conditional for non-episode chats", () => {
  assert.match(buildOpeningInstruction(), /如用户只是普通闲聊或小改/);
});

test("opening instruction covers requirement-to-task-tree entry B", () => {
  assert.match(buildOpeningInstruction(), /需求直达/);
  assert.match(buildOpeningInstruction(), /serial_fan_out/);
  assert.match(buildOpeningInstruction(), /season{title,requirement,plan}/);
});

test("plan strip hides without script nodes", () => {
  assert.equal(deriveEpisodePlan([]), null);
  assert.equal(
    deriveEpisodePlan([{ id: "n9", kind: "image", title: "x" } as unknown as WorkflowNode]),
    null,
  );
});

test("plan strip derives phases from script content", () => {
  const bare = deriveEpisodePlan([scriptNode({ kind: "script" })])!;
  assert.deepEqual(bare.map((s) => s.status), ["done", "active", "pending", "pending"]);

  const partial = deriveEpisodePlan([
    scriptNode({ kind: "script", scenes: [{ id: "s1", shots: [shot("a", true), shot("b", false)] }] }),
  ])!;
  assert.deepEqual(partial.map((s) => s.status), ["done", "done", "active", "pending"]);
  assert.equal(partial[2].title, "生成 1/2");

  const allMedia = deriveEpisodePlan([
    scriptNode({ kind: "script", scenes: [{ id: "s1", shots: [shot("a", true)] }] }),
  ])!;
  assert.deepEqual(allMedia.map((s) => s.status), ["done", "done", "done", "active"]);

  // Legacy { shots } shape counts without media state.
  const legacy = deriveEpisodePlan([scriptNode({ shots: [{ number: 1 }] })])!;
  assert.deepEqual(legacy.map((s) => s.status), ["done", "done", "active", "pending"]);
});

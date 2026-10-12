import assert from "node:assert/strict";
import { test } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { deriveNodeBadges } from "./node-badge-track";

function makeNode(kind: Parameters<typeof addWorkflowNode>[1], patch: Partial<WorkflowNode> = {}): WorkflowNode {
  const created = addWorkflowNode(createEmptyWorkflow(), kind, { x: 0, y: 0 });
  const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
  return { ...node, ...patch };
}

test("deriveNodeBadges empty node has no storage/count/model/metric", () => {
  const badges = deriveNodeBadges(makeNode("image"));
  assert.equal(badges.storage, undefined);
  assert.equal(badges.count, undefined);
  assert.equal(badges.model, undefined);
  assert.equal(badges.metric, undefined);
  assert.equal(badges.kindTag, undefined);
});

test("deriveNodeBadges uploaded when assetIds present", () => {
  const node = makeNode("image", { content: { kind: "image", url: "https://x/1.png", assetIds: ["ast_1"] } });
  assert.equal(deriveNodeBadges(node).storage, "uploaded");
});

test("deriveNodeBadges local when content without assetIds", () => {
  const node = makeNode("video", { content: { kind: "video", videoUrl: "blob:http://localhost/x" } });
  assert.equal(deriveNodeBadges(node).storage, "local");
});

test("deriveNodeBadges counts multiple images", () => {
  const node = makeNode("image", { content: { kind: "image", urls: ["a", "b", "c"] } });
  assert.equal(deriveNodeBadges(node).count, "图片3");
});

test("deriveNodeBadges single image has no count", () => {
  const node = makeNode("image", { content: { kind: "image", url: "a" } });
  assert.equal(deriveNodeBadges(node).count, undefined);
});

test("deriveNodeBadges director carries 3D kind tag", () => {
  assert.equal(deriveNodeBadges(makeNode("director")).kindTag, "3D");
  assert.equal(deriveNodeBadges(makeNode("image")).kindTag, undefined);
});

test("deriveNodeBadges caps tags at 3 with overflow", () => {
  const node = makeNode("text", { tags: ["a", "b", "c", "d", "e"] });
  const badges = deriveNodeBadges(node);
  assert.deepEqual(badges.tags, ["a", "b", "c"]);
  assert.equal(badges.tagsOverflow, 2);
});

test("deriveNodeBadges exposes generation model", () => {
  const node = makeNode("video", { content: { kind: "video", model: "kling-2" } });
  assert.equal(deriveNodeBadges(node).model, "kling-2");
});

test("deriveNodeBadges formats audio duration", () => {
  const node = makeNode("audio", { content: { kind: "audio", audioUrl: "x", durationMs: 125000 } });
  assert.equal(deriveNodeBadges(node).metric, "2:05");
});

test("deriveNodeBadges counts text characters", () => {
  const node = makeNode("text", { content: { kind: "text", body: "知影测试" } });
  assert.equal(deriveNodeBadges(node).metric, "4字");
});

test("deriveNodeBadges counts script shots v1 and v2", () => {
  const v1 = makeNode("script", { content: { kind: "script", shots: [{}, {}] } as never });
  assert.equal(deriveNodeBadges(v1).metric, "2镜");
  const v2 = makeNode("script", { content: { kind: "script", scenes: [{ shots: [{}] }, { shots: [{}, {}] }] } as never });
  assert.equal(deriveNodeBadges(v2).metric, "3镜");
});

import assert from "node:assert/strict";
import { test } from "vitest";

import {
  createPileGroup,
  isPileGroup,
  PILE_MAX_MEMBERS,
  pileMemberMedia,
  type WorkflowNode,
  type WorkflowNodeId,
} from "./workflow-model";

/** 堆叠语义纯函数层（G2 ③）：kind 标记 / 折叠创建 / 50 上限 / 成员媒体提取。 */

const mediaNode = (id: `node_${string}`, kind: "image" | "video" | "audio" | "text", content?: WorkflowNode["content"]): WorkflowNode =>
  ({ id, kind, title: id, box: { x: 0, y: 0, width: 100, height: 80 }, content }) as unknown as WorkflowNode;

test("createPileGroup：kind:'pile' + collapsed 一次落定，成员截到 50", () => {
  const ids = Array.from({ length: 55 }, (_, i) => `node_${i}` as WorkflowNodeId);
  const group = createPileGroup({ id: "pile_1", title: "堆叠 1", nodeIds: ids });
  assert.equal(group.kind, "pile");
  assert.equal(group.collapsed, true);
  assert.equal(group.nodeIds.length, PILE_MAX_MEMBERS);
  assert.equal(group.nodeIds.at(-1), `node_${PILE_MAX_MEMBERS - 1}`);
});

test("isPileGroup：kind 标记为准，pile_ 前缀兼容旧生成堆叠，普通组为否", () => {
  assert.equal(isPileGroup({ id: "pile_a", title: "", nodeIds: [], collapsed: true, kind: "pile" }), true);
  // 标记落地前已持久化的生成堆叠（pile_ id + 无 kind）仍按 pile 渲染。
  assert.equal(isPileGroup({ id: "pile_legacy", title: "", nodeIds: [], collapsed: true }), true);
  assert.equal(isPileGroup({ id: "grp_1", title: "", nodeIds: [], collapsed: true }), false);
});

test("pileMemberMedia：图片取首图，视频取 poster/源址，无媒体为 null", () => {
  const image = mediaNode("node_i", "image", { kind: "image", urls: ["u1.png", "u2.png"] });
  assert.deepEqual(pileMemberMedia(image), { type: "image", url: "u1.png" });
  const video = mediaNode("node_v", "video", { kind: "video", videoUrl: "v.mp4", thumbnailUrl: "poster.png" });
  assert.deepEqual(pileMemberMedia(video), { type: "image", url: "poster.png" });
  const videoNoPoster = mediaNode("node_v2", "video", { kind: "video", videoUrl: "v.mp4" });
  assert.deepEqual(pileMemberMedia(videoNoPoster), { type: "video", url: "v.mp4" });
  const empty = mediaNode("node_e", "text");
  assert.equal(pileMemberMedia(empty), null);
});

import assert from "node:assert/strict";
import { test } from "vitest";

import { buildLocalEditPrompt, buildShotSpawnInput } from "./use-script-generate";
import type { SceneSection, StoryboardShot } from "@/lib/zhiying/workflow-types";

const shot: StoryboardShot = {
  id: "sh_1", number: 1, shotSize: "WS", cameraAngle: "eye", cameraMove: "static",
  visual: "少女站在天台边缘", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: ["node_char_1"],
};
const scene: SceneSection = { id: "sc_1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [], shots: [] };
const assetIdOfNode = (id: string) => (id === "node_char_1" ? "asset_char_1" : undefined);

test("buildLocalEditPrompt：指令式形态，不拼全量 visual", () => {
  assert.equal(
    buildLocalEditPrompt("背景换成暖灰色"),
    "仅按指令修改：背景换成暖灰色。其余画面内容、构图、主体与风格与源图保持一致",
  );
  // 固定尾段恒在；prompt 只由 instruction 组成（无 shot.visual 参与的参数）
  assert.ok(buildLocalEditPrompt("x").endsWith("。其余画面内容、构图、主体与风格与源图保持一致"));
});

test("buildShotSpawnInput：styleTitle 注入首帧 prompt，风格资产不进 sourceAssetIds", () => {
  const input = buildShotSpawnInput(shot, scene, { kind: "image", assetIdOfNode, styleTitle: "赛博霓虹" });
  assert.ok(input.prompt.endsWith("，风格参考：赛博霓虹"));
  assert.deepEqual(input.sourceAssetIds, ["asset_char_1"]);
});

test("buildShotSpawnInput：promptOverride 覆盖 image 与 video 的自动组装（G5）", () => {
  const overridden = { ...shot, promptOverride: "自定义画面提示词" };
  assert.equal(buildShotSpawnInput(overridden, scene, { kind: "image", assetIdOfNode }).prompt, "自定义画面提示词");
  assert.equal(buildShotSpawnInput(overridden, scene, { kind: "video", assetIdOfNode }).prompt, "自定义画面提示词");
  // 无 override 时 video 走 shotToVideoPrompt（含运镜）
  assert.ok(buildShotSpawnInput(shot, scene, { kind: "video", assetIdOfNode }).prompt.includes("运镜"));
});

test("buildShotSpawnInput：sceneRef（G7）场景参考资产与 prompt 注明，角色之后构图之前由 spawn 合并", () => {
  const withLoc: SceneSection = { ...scene, locationRef: "node_loc_1", locationRefAsReference: true };
  const assetMap: Record<string, string> = { node_char_1: "asset_char_1", node_loc_1: "asset_loc_1" };
  const input = buildShotSpawnInput({ ...shot, compositionRefNodeId: "node_comp_1" }, withLoc, {
    kind: "image", assetIdOfNode: (id) => assetMap[id],
  });
  assert.equal(input.sceneRefAssetId, "asset_loc_1");
  assert.deepEqual(input.sourceAssetIds, ["asset_char_1"]); // 角色仍是 sourceAssetIds，场景/构图独立透传
  assert.ok(input.prompt.includes("场景背景参考所给参考图，保持同一地点的连续性"));
  // 关闭开关或地点无 assetId 时不并入
  assert.equal(buildShotSpawnInput(shot, { ...withLoc, locationRefAsReference: false }, { kind: "image", assetIdOfNode }).sceneRefAssetId, undefined);
  assert.equal(buildShotSpawnInput(shot, scene, { kind: "image", assetIdOfNode }).sceneRefAssetId, undefined);
});

test("buildShotSpawnInput：audio 形态——prompt=台词、无源资产（G2）", () => {
  const input = buildShotSpawnInput({ ...shot, dialogue: "这座城市从不入睡" }, scene, { kind: "audio", assetIdOfNode });
  assert.equal(input.kind, "audio");
  assert.equal(input.prompt, "这座城市从不入睡");
  assert.deepEqual(input.sourceAssetIds, []);
});

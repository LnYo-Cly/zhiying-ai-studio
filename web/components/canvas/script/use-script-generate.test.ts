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

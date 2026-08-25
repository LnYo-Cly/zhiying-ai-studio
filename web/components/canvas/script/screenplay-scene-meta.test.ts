import assert from "node:assert/strict";
import { test } from "vitest";

import { formatSceneMeta, formatTotalRuntime, sceneEstimateSeconds } from "./screenplay-scene-meta";
import type { SceneSection, StoryboardShot } from "@/lib/zhiying/workflow-types";

const shot = (n: number, durationSeconds: number): StoryboardShot => ({
  id: `sh_${n}`, number: n, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
  visual: "", dialogue: "", sfx: "", durationSeconds, characterRefs: [],
});
const scene = (patch: Partial<SceneSection> = {}): SceneSection => ({
  id: "sc_1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [], shots: [], ...patch,
});

test("sceneEstimateSeconds：shots 时长和优先，无 shots 走正文粗估", () => {
  assert.deepEqual(sceneEstimateSeconds(scene({ shots: [shot(1, 4), shot(2, 8)] })), { seconds: 12, source: "shots" });
  // 2 行正文（1 行「林晚：」台词）→ 2×4 + 1×3
  assert.deepEqual(sceneEstimateSeconds(scene({ body: "林晚：你来了。\n雨水顺着栏杆流下。" })), { seconds: 11, source: "estimate" });
  assert.deepEqual(sceneEstimateSeconds(scene({ body: "" })), { seconds: 0, source: "estimate" });
});

test("formatSceneMeta：场号/内外景/时间/秒数标签", () => {
  assert.deepEqual(formatSceneMeta(scene({ shots: [shot(1, 8), shot(2, 24)] }), 2), {
    number: 3, intExt: "INT", time: "夜", secondsLabel: "2 镜 · 32s",
  });
  assert.equal(formatSceneMeta(scene({ heading: "EXT. 街口 - 黄昏", body: "车流。" }), 0).intExt, "EXT");
  assert.equal(formatSceneMeta(scene({ heading: "新场次" }), 0).intExt, "");
  assert.equal(formatSceneMeta(scene({ body: "一行正文。" }), 0).secondsLabel, "约 4s");
});

test("formatTotalRuntime：全 scenes 预估和，分秒格式", () => {
  const scenes = [
    scene({ id: "a", shots: [shot(1, 30), shot(2, 30)] }), // 60s shots
    scene({ id: "b", body: "林晚：走。\n两人下楼。" }), // 11s estimate
  ];
  assert.equal(formatTotalRuntime(scenes), "全片约 1 分 11 秒");
  assert.equal(formatTotalRuntime([scene({ body: "一行。" })]), "全片约 4 秒");
  assert.equal(formatTotalRuntime([]), "全片约 0 秒");
});

import assert from "node:assert/strict";
import { test } from "vitest";

import { fountainToScenes, scenesToFountain } from "./fountain";
import type { SceneSection, ScriptNodeContentV2, StoryboardShot } from "./workflow-types";

function scene(patch: Partial<SceneSection> = {}): SceneSection {
  return { id: "sc_1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [], shots: [], ...patch };
}

function shot(patch: Partial<StoryboardShot> = {}): StoryboardShot {
  return {
    id: "sh_1", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
    visual: "", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [], ...patch,
  };
}

function content(scenes: SceneSection[]): ScriptNodeContentV2 {
  return { kind: "script", scenes };
}

test("scenes → fountain → scenes 往返保持 heading/body", () => {
  const scenes = [
    scene({ body: "她走到栏杆边。\n\n风把头发吹起。" }),
    scene({ heading: "EXT. 街口 - 日", body: "出租车驶远。" }),
  ];
  const out = fountainToScenes(scenesToFountain(content(scenes)));
  assert.equal(out.length, 2);
  assert.equal(out[0].heading, "INT. 天台 - 夜");
  assert.equal(out[0].body, "她走到栏杆边。\n\n风把头发吹起。");
  assert.equal(out[1].heading, "EXT. 街口 - 日");
  assert.equal(out[1].body, "出租车驶远。");
  assert.deepEqual(out[0].shots, []);
});

test("body 为空时用 shots 合成正文，对白块角色 cue 大写居中", () => {
  const text = scenesToFountain(content([scene({
    body: "",
    shots: [
      shot({ visual: "少女立于栏杆边", dialogue: "这座城市从不入睡", characterRefs: ["nd_a"] }),
      shot({ dialogue: "风声盖过了回答" }),
    ],
  })]), { nd_a: "林知遥" });
  assert.ok(text.includes("INT. 天台 - 夜"));
  assert.ok(text.includes("少女立于栏杆边"));
  assert.match(text, /^\s{20,}林知遥$/mu);
  assert.ok(text.includes("林知遥\n这座城市从不入睡"));
  // 无角色名 → 旁白
  assert.match(text, /^\s{20,}旁白$/mu);
});

test("英文名 cue 转大写", () => {
  const text = scenesToFountain(content([scene({
    shots: [shot({ dialogue: "we move at dawn", characterRefs: ["nd_b"] })],
  })]), { nd_b: "Lin Zhiyao" });
  assert.match(text, /^\s{20,}LIN ZHIYAO$/mu);
});

test("无场景头文本全进默认场", () => {
  const out = fountainToScenes("路人甲匆匆走过。\n他说了句话。");
  assert.equal(out.length, 1);
  assert.equal(out[0].heading, "默认场");
  assert.equal(out[0].body, "路人甲匆匆走过。\n他说了句话。");
});

test("空 content 导出不炸且为空串", () => {
  assert.equal(scenesToFountain(content([])), "");
});

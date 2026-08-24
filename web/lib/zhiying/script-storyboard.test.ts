import assert from "node:assert/strict";
import { test } from "vitest";

import {
  FOCAL_LENGTH_OPTIONS, mergeBreakdown, shotToImagePrompt, shotToVideoPrompt,
} from "./script-storyboard";
import type { SceneSection, ScriptNodeContentV2, StoryboardShot } from "./workflow-types";

function shot(patch: Partial<StoryboardShot> = {}): StoryboardShot {
  return {
    id: "sh_1", number: 1, shotSize: "WS", cameraAngle: "low", cameraMove: "dolly-in",
    visual: "少女站在天台边缘眺望城市灯火", dialogue: "这座城市从不入睡",
    sfx: "风声呼啸", durationSeconds: 5, characterRefs: [], ...patch,
  };
}

function scene(patch: Partial<SceneSection> = {}): SceneSection {
  return {
    id: "sc_1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [],
    shots: [], ...patch,
  };
}

test("FOCAL_LENGTH_OPTIONS 覆盖广角到长焦档位", () => {
  assert.deepEqual(FOCAL_LENGTH_OPTIONS, [18, 24, 28, 35, 50, 65, 85, 135, 600]);
});

test("shotToImagePrompt v2：场景头+景别+焦距+机位+画面+台词+SFX", () => {
  const out = shotToImagePrompt(shot({ focalLength: 35 }), scene());
  assert.equal(out, "天台，夜，全景，35mm，仰拍，少女站在天台边缘眺望城市灯火，台词「这座城市从不入睡」，SFX：风声呼啸");
});

test("shotToImagePrompt v2：无焦距/无台词音效/无场景头的形态", () => {
  const bare = "全景，仰拍，少女站在天台边缘眺望城市灯火";
  assert.equal(shotToImagePrompt(shot({ focalLength: undefined, dialogue: "", sfx: "" }), scene({ heading: "" })), bare);
  assert.equal(shotToImagePrompt(shot({ focalLength: 0, dialogue: "", sfx: "" })), bare);
});

test("shotToImagePrompt v2：compositionRef 注入构图参考注明", () => {
  const out = shotToImagePrompt(shot(), scene(), { compositionRef: "node_img_1" });
  assert.ok(out.endsWith("，构图与站位参考所给参考图，保持角色一致性"));
  assert.ok(!shotToImagePrompt(shot(), scene(), {}).includes("构图与站位"));
});

test("shotToImagePrompt v2：styleTitle 注入/清除「风格参考」段", () => {
  const withStyle = shotToImagePrompt(shot(), scene(), { styleTitle: "赛博霓虹" });
  assert.ok(withStyle.endsWith("，风格参考：赛博霓虹"));
  assert.ok(!shotToImagePrompt(shot(), scene(), {}).includes("风格参考"));
  const both = shotToImagePrompt(shot(), scene(), { compositionRef: "node_img_1", styleTitle: "赛博霓虹" });
  assert.ok(both.includes("构图与站位参考所给参考图，保持角色一致性，风格参考：赛博霓虹"));
});

test("shotToVideoPrompt v2：运镜 + 场级 BGM；无 music 不拼 BGM", () => {
  const withMusic = shotToVideoPrompt(shot({ focalLength: 50 }), scene({ music: "低沉弦乐" }));
  assert.equal(
    withMusic,
    "天台，夜，全景，50mm，仰拍，少女站在天台边缘眺望城市灯火，台词「这座城市从不入睡」，SFX：风声呼啸，运镜：推镜，BGM：低沉弦乐",
  );
  const noMusic = shotToVideoPrompt(shot(), scene());
  assert.ok(noMusic.endsWith("，运镜：推镜"));
  assert.ok(!noMusic.includes("BGM"));
});

test("mergeBreakdown keepIds：选中态字段保旧、focalLength/music 按 LLM 输出取舍", () => {
  const prev: ScriptNodeContentV2 = {
    kind: "script",
    styleRefNodeId: "node_style_1",
    scenes: [scene({
      id: "sc_old", locationRef: "node_loc_1", music: "旧 BGM",
      characterRefs: ["node_char_1"],
      shots: [shot({
        id: "sh_old", compositionRefNodeId: "node_comp_1", firstFrameNodeId: "node_ff_1", focalLength: 85,
      })],
    })],
  };
  const llmScenes: SceneSection[] = [scene({
    // LLM 不输出 compositionRefNodeId/firstFrameNodeId；focalLength 空输出 0
    shots: [shot({ id: "", focalLength: 0 })],
  })];

  const merged = mergeBreakdown(prev, llmScenes, { keepIds: true });
  assert.equal(merged.styleRefNodeId, "node_style_1");
  const out = merged.scenes[0];
  assert.equal(out.id, "sc_old");
  assert.equal(out.locationRef, "node_loc_1");
  assert.equal(out.music, "旧 BGM"); // LLM 空 → 保旧
  const outShot = out.shots[0];
  assert.equal(outShot.compositionRefNodeId, "node_comp_1");
  assert.equal(outShot.firstFrameNodeId, "node_ff_1");
  assert.equal(outShot.focalLength, 85); // LLM 0 → 保旧
  assert.equal(outShot.number, 1);
});

test("mergeBreakdown keepIds：LLM 新输出 focalLength/music 生效", () => {
  const prev: ScriptNodeContentV2 = {
    kind: "script",
    scenes: [scene({ music: "旧 BGM", shots: [shot({ focalLength: 85 })] })],
  };
  const merged = mergeBreakdown(prev, [scene({ music: "新 BGM", shots: [shot({ focalLength: 24 })] })], { keepIds: true });
  assert.equal(merged.scenes[0].music, "新 BGM");
  assert.equal(merged.scenes[0].shots[0].focalLength, 24);
});

test("mergeBreakdown：新场无旧对应时不炸、不保留引用", () => {
  const prev: ScriptNodeContentV2 = { kind: "script", scenes: [] };
  const merged = mergeBreakdown(prev, [scene({ shots: [shot()] })], { keepIds: true });
  assert.equal(merged.scenes.length, 1);
  assert.ok(merged.scenes[0].id);
  assert.equal(merged.scenes[0].shots[0].compositionRefNodeId, undefined);
  assert.equal(merged.scenes[0].shots[0].firstFrameNodeId, undefined);
});

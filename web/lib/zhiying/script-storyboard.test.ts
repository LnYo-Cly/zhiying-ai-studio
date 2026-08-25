import assert from "node:assert/strict";
import { test } from "vitest";

import {
  CAMERA_MOVE_GLYPHS, FOCAL_LENGTH_OPTIONS, matchCastToNodes, mergeBreakdown, readScriptContent, scriptProgress, shotReferencedNames, shotToImagePrompt, shotToVideoPrompt,
} from "./script-storyboard";
import type { SceneSection, ScriptNodeContentV2, StoryboardShot, WorkflowNode } from "./workflow-types";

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

test("FOCAL_LENGTH_OPTIONS 覆盖广角到长焦档位（T4 补 100/200）", () => {
  assert.deepEqual(FOCAL_LENGTH_OPTIONS, [18, 24, 28, 35, 50, 65, 85, 100, 135, 200, 600]);
});

const ALL_CAMERA_MOVES = ["static", "pan", "tilt", "dolly-in", "dolly-out", "tracking", "crane", "handheld", "orbit"];

test("CAMERA_MOVE_GLYPHS：每个运镜档都有图形语言", () => {
  for (const move of ALL_CAMERA_MOVES) {
    assert.match(CAMERA_MOVE_GLYPHS[move] ?? "", /\S/u, `运镜 ${move} 缺图形符号`);
  }
});

test("scriptProgress：validNodeIds 传入时 dangling 首帧不计（不传行为不变）", () => {
  const content: ScriptNodeContentV2 = {
    kind: "script",
    scenes: [scene({ shots: [shot({ firstFrameNodeId: "node_alive" }), shot({ id: "sh_2", number: 2, firstFrameNodeId: "node_ghost" })] })],
  };
  assert.deepEqual(scriptProgress(content), { total: 2, withFirstFrame: 2, generating: 0, staleScenes: 0 });
  assert.deepEqual(scriptProgress(content, new Set(["node_alive"])), { total: 2, withFirstFrame: 1, generating: 0, staleScenes: 0 });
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

test("shotToImagePrompt v2：G18 lighting/performance 在 visual 之后并入，可空省略", () => {
  const out = shotToImagePrompt(shot({ lighting: "侧逆光，霓虹反光", performance: "压抑克制，手指颤抖" }), scene());
  assert.ok(out.includes("少女站在天台边缘眺望城市灯火，光线：侧逆光，霓虹反光，表演：压抑克制，手指颤抖，台词「这座城市从不入睡」"));
  assert.ok(!shotToImagePrompt(shot({ lighting: " ", performance: "" }), scene()).includes("光线："));
  assert.ok(!shotToImagePrompt(shot(), scene()).includes("表演："));
});

test("shotToImagePrompt v2：G16 构图多选下 compositionRef 传 boolean（truthy 语义）", () => {
  assert.ok(shotToImagePrompt(shot(), scene(), { compositionRef: true }).includes("构图与站位参考"));
  assert.ok(!shotToImagePrompt(shot(), scene(), { compositionRef: false }).includes("构图与站位参考"));
});

test("shotToImagePrompt v2：styleTitle 注入/清除「风格参考」段", () => {
  const withStyle = shotToImagePrompt(shot(), scene(), { styleTitle: "赛博霓虹" });
  assert.ok(withStyle.endsWith("，风格参考：赛博霓虹"));
  assert.ok(!shotToImagePrompt(shot(), scene(), {}).includes("风格参考"));
  const both = shotToImagePrompt(shot(), scene(), { compositionRef: "node_img_1", styleTitle: "赛博霓虹" });
  assert.ok(both.includes("构图与站位参考所给参考图，保持角色一致性，风格参考：赛博霓虹"));
});

test("shotToImagePrompt v2：sceneRef 注入场景参考注明（G7）", () => {
  const out = shotToImagePrompt(shot(), scene(), { sceneRef: true });
  assert.ok(out.includes("场景背景参考所给参考图，保持同一地点的连续性"));
  assert.ok(!shotToImagePrompt(shot(), scene(), {}).includes("场景背景参考"));
});

test("T3 点名式参考注入：referencedNames 优先于泛化注明", () => {
  const out = shotToImagePrompt(shot(), scene(), { referencedNames: ["林晚（角色）", "便利店（场景）"] });
  assert.ok(out.includes("画面参考：@林晚（角色）、@便利店（场景），保持一致性"));
  assert.ok(!out.includes("所给参考图"));
});

test("T3 shotReferencedNames：角色/场景/构图分组点名，解析不到的跳过", () => {
  const withRefs = shot({ characterRefs: ["node_char_1", "node_ghost"], compositionRefNodeIds: ["node_comp_1"] });
  const withLoc: SceneSection = scene({ locationRef: "node_loc_1", locationRefAsReference: true });
  const labelOf = (id: string) => ({ node_char_1: "林晚", node_loc_1: "便利店", node_comp_1: "分镜图A" })[id];
  assert.deepEqual(shotReferencedNames(withRefs, withLoc, labelOf), ["林晚（角色）", "便利店（场景）", "分镜图A（构图）"]);
  // locationRefAsReference 关闭 → 场景不点名；无 labelOfNode → 空（回落泛化注明）
  assert.deepEqual(shotReferencedNames(withRefs, { ...withLoc, locationRefAsReference: false }, labelOf), ["林晚（角色）", "分镜图A（构图）"]);
  assert.deepEqual(shotReferencedNames(withRefs, withLoc), []);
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
      id: "sc_old", locationRef: "node_loc_1", locationRefAsReference: true, music: "旧 BGM",
      characterRefs: ["node_char_1"],
      shots: [shot({
        id: "sh_old", compositionRefNodeId: "node_comp_1", firstFrameNodeId: "node_ff_1", focalLength: 85,
        promptOverride: "旧自定义提示词", lastGenAssetIds: ["asset_1"], audioNodeId: "node_audio_1",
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
  assert.equal(out.locationRefAsReference, true); // 用户开关保旧
  assert.equal(out.music, "旧 BGM"); // LLM 空 → 保旧
  const outShot = out.shots[0];
  assert.equal(outShot.compositionRefNodeId, "node_comp_1");
  assert.equal(outShot.firstFrameNodeId, "node_ff_1");
  assert.equal(outShot.focalLength, 85); // LLM 0 → 保旧
  assert.equal(outShot.audioNodeId, "node_audio_1"); // 结果节点保旧
  assert.deepEqual(outShot.lastGenAssetIds, ["asset_1"]); // 历史事实保旧
  assert.equal(outShot.promptOverride, undefined); // visual 已变：自定义提示词过期清空（G5）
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

test("mergeBreakdown keepIds：G18 lighting/performance 同 music 规则（LLM 非空用新否则保旧）", () => {
  const prev: ScriptNodeContentV2 = { kind: "script", scenes: [scene({ shots: [shot({ lighting: "旧光线", performance: "旧表演" })] })] };
  const kept = mergeBreakdown(prev, [scene({ shots: [shot({ lighting: "", performance: undefined })] })], { keepIds: true });
  assert.equal(kept.scenes[0].shots[0].lighting, "旧光线");
  assert.equal(kept.scenes[0].shots[0].performance, "旧表演");
  const fresh = mergeBreakdown(prev, [scene({ shots: [shot({ lighting: "新光线", performance: "新表演" })] })], { keepIds: true });
  assert.equal(fresh.scenes[0].shots[0].lighting, "新光线");
  assert.equal(fresh.scenes[0].shots[0].performance, "新表演");
});

test("mergeBreakdown keepIds：G16 compositionRefNodeIds 保旧（数组选中态）", () => {
  const prev: ScriptNodeContentV2 = { kind: "script", scenes: [scene({ shots: [shot({ compositionRefNodeIds: ["node_c1", "node_c2"] })] })] };
  const merged = mergeBreakdown(prev, [scene({ shots: [shot()] })], { keepIds: true });
  assert.deepEqual(merged.scenes[0].shots[0].compositionRefNodeIds, ["node_c1", "node_c2"]);
});

test("matchCastToNodes：精确优先于包含、去空白归一、未命中去空去重收集", () => {
  const nodes = [
    { id: "node_char_1", title: "林晚" },
    { id: "node_char_2", title: "陈 默" },
    { id: "node_img_1", title: "林晚 三视图" },
  ];
  const scenes = [scene({ shots: [
    shot({ id: "sh_a", castNames: ["林晚", "陈默", "神秘人"] }),
    shot({ id: "sh_b", castNames: ["林 晚", "神秘人", "  "] }),
    shot({ id: "sh_c" }),
  ] })];
  const { byShotId, unmatched } = matchCastToNodes(scenes, nodes);
  // 「林晚」精确命中 node_char_1（而非包含匹配的「林晚 三视图」）；「陈默」去空白命中「陈 默」
  assert.deepEqual(byShotId.sh_a, ["node_char_1", "node_char_2"]);
  assert.deepEqual(byShotId.sh_b, ["node_char_1"]);
  assert.equal(byShotId.sh_c, undefined);
  assert.deepEqual(unmatched, ["神秘人"]); // 跨镜同名只收一次；纯空白名丢弃
});

test("matchCastToNodes：包含匹配双向（标题含名/名含标题），空标题不误命中", () => {
  const nodes = [
    { id: "node_a", title: "女主角林晚" },
    { id: "node_b", title: "" },
  ];
  const { byShotId, unmatched } = matchCastToNodes([scene({ shots: [shot({ id: "sh_1", castNames: ["林晚", "女主角林晚 全身", "林晚（少年）"] })] })], nodes);
  // 「林晚」⊂ 标题、「女主角林晚 全身」⊃ 标题都命中 node_a；互不包含的「林晚（少年）」未命中；空标题永不命中
  assert.deepEqual(byShotId.sh_1, ["node_a", "node_a"]);
  assert.deepEqual(unmatched, ["林晚（少年）"]);
});

test("mergeBreakdown：castNames 每次重拆取 LLM 新值（不保旧）", () => {
  const prev: ScriptNodeContentV2 = { kind: "script", scenes: [scene({ shots: [shot({ castNames: ["旧名"] })] })] };
  const fresh = mergeBreakdown(prev, [scene({ shots: [shot({ castNames: ["新名"] })] })], { keepIds: true });
  assert.deepEqual(fresh.scenes[0].shots[0].castNames, ["新名"]);
  const gone = mergeBreakdown(prev, [scene({ shots: [shot()] })], { keepIds: true });
  assert.equal(gone.scenes[0].shots[0].castNames, undefined);
});

function nodeWith(content: ScriptNodeContentV2): WorkflowNode {
  return { id: "node_script", kind: "script", title: "t", subtitle: "", summary: "", detail: "", tags: [], metrics: [], actions: [], preview: { kind: "text" }, box: { x: 0, y: 0, width: 100, height: 100 }, status: "default", config: {}, content };
}

test("readScriptContent：G16 旧 compositionRefNodeId 读取时并入数组；已有数组不动、无引用不加字段", () => {
  const legacy = readScriptContent(nodeWith({ kind: "script", scenes: [scene({ shots: [shot({ compositionRefNodeId: "node_comp_old" })] })] }));
  assert.deepEqual(legacy.scenes[0].shots[0].compositionRefNodeIds, ["node_comp_old"]);
  assert.equal(legacy.scenes[0].shots[0].compositionRefNodeId, "node_comp_old"); // 旧字段读取兼容

  const multi = readScriptContent(nodeWith({ kind: "script", scenes: [scene({ shots: [shot({ compositionRefNodeIds: ["a", "b"], compositionRefNodeId: "a" })] })] }));
  assert.deepEqual(multi.scenes[0].shots[0].compositionRefNodeIds, ["a", "b"]);

  const none = readScriptContent(nodeWith({ kind: "script", scenes: [scene({ shots: [shot()] })] }));
  assert.equal(none.scenes[0].shots[0].compositionRefNodeIds, undefined);
  assert.equal(none.scenes[0].shots[0].compositionRefNodeId, undefined);
});

import { describe, expect, it } from "vitest";
import { collectGuideRefs, computeGuideState, type GuideRefsStatus } from "./script-guide";
import type { ScriptNodeContentV2 } from "./workflow-types";

const emptyRefs: GuideRefsStatus = { missingAssets: 0, requiredAssets: [] };

function contentOf(overrides: Partial<ScriptNodeContentV2> = {}): ScriptNodeContentV2 {
  return { kind: "script", scenes: [], ...overrides };
}

describe("computeGuideState", () => {
  it("空 content：剧本为 active，其余 todo", () => {
    const steps = computeGuideState(contentOf(), emptyRefs);
    expect(steps[0]).toMatchObject({ key: "screenplay", status: "active" });
    expect(steps.slice(1).every((s) => s.status === "todo")).toBe(true);
  });

  it("有剧本无资产缺图：资产 done，提示词 active", () => {
    const content = contentOf({ scenes: [{ id: "s1", heading: "INT. 天台 - 夜", synopsis: "", body: "正文", characterRefs: [], shots: [] }] });
    const steps = computeGuideState(content, emptyRefs);
    expect(steps[0].status).toBe("done");
    expect(steps[1]).toMatchObject({ key: "assets", status: "done" });
    expect(steps[2]).toMatchObject({ key: "prompts", status: "active" });
  });

  it("引用缺图：资产 active 且 hint 计数", () => {
    const content = contentOf({ scenes: [{ id: "s1", heading: "INT. x - 夜", synopsis: "", body: "b", characterRefs: ["n1"], shots: [] }] });
    const refs: GuideRefsStatus = { missingAssets: 2, requiredAssets: [{ nodeId: "n1", label: "林晚", kind: "character", hasImage: false }] };
    const steps = computeGuideState(content, refs);
    expect(steps[1]).toMatchObject({ key: "assets", status: "active", hint: "2 个引用资产缺图" });
  });

  it("全镜 visual 就绪：提示词 done，首帧 active 计数正确", () => {
    const content = contentOf({ scenes: [{ id: "s1", heading: "h", synopsis: "", body: "b", characterRefs: [], shots: [
      { id: "a", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "画面", dialogue: "", sfx: "", durationSeconds: 4, characterRefs: [] },
      { id: "b", number: 2, shotSize: "CU", cameraAngle: "eye", cameraMove: "static", visual: "画面", dialogue: "台词", sfx: "", durationSeconds: 4, characterRefs: [] },
    ] }] });
    const steps = computeGuideState(content, emptyRefs);
    expect(steps[2]).toMatchObject({ key: "prompts", status: "done" });
    expect(steps[3]).toMatchObject({ key: "frames", status: "done" });
    expect(steps[4]).toMatchObject({ key: "av", status: "active" });
  });

  it("有台词镜未配音：av active 显示配音进度", () => {
    const content = contentOf({ scenes: [{ id: "s1", heading: "h", synopsis: "", body: "b", characterRefs: [], shots: [
      { id: "a", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "v", dialogue: "你好", sfx: "", durationSeconds: 4, characterRefs: [], firstFrameNodeId: "f1", audioNodeId: "au1" },
    ] }] });
    const steps = computeGuideState(content, emptyRefs);
    expect(steps[3]).toMatchObject({ key: "frames", status: "done" });
    expect(steps[4]).toMatchObject({ key: "av", status: "done" });
    expect(steps[5]).toMatchObject({ key: "film", status: "active" });
  });
});

describe("collectGuideRefs", () => {
  it("角色/场景/风格去重收集与缺图计数", () => {
    const content = contentOf({
      styleRefNodeId: "st1",
      scenes: [
        { id: "s1", heading: "h", synopsis: "", body: "b", locationRef: "sc1", characterRefs: [], shots: [
          { id: "a", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "v", dialogue: "", sfx: "", durationSeconds: 4, characterRefs: ["c1", "c2"] },
          { id: "b", number: 2, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "v", dialogue: "", sfx: "", durationSeconds: 4, characterRefs: ["c1"] },
        ] },
        { id: "s2", heading: "h", synopsis: "", body: "b", locationRef: "sc1", characterRefs: [], shots: [] },
      ],
    });
    const refs = collectGuideRefs(content, (id) => ({ c1: "林晚", c2: "陈默", sc1: "便利店", st1: "冷色" })[id], (id) => id !== "c2");
    expect(refs.requiredAssets).toHaveLength(4);
    expect(refs.missingAssets).toBe(1);
    expect(refs.requiredAssets.find((a) => a.nodeId === "c2")).toMatchObject({ label: "陈默", hasImage: false });
  });

  it("构图引用（多选 + 旧单值回落）计入清单与缺图计数", () => {
    const content = contentOf({
      scenes: [{ id: "s1", heading: "h", synopsis: "", body: "b", characterRefs: [], shots: [
        { id: "a", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "v", dialogue: "", sfx: "", durationSeconds: 4, characterRefs: [], compositionRefNodeIds: ["k1", "k2"] },
        { id: "b", number: 2, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "v", dialogue: "", sfx: "", durationSeconds: 4, characterRefs: [], compositionRefNodeId: "k1" },
      ] }],
    });
    const refs = collectGuideRefs(content, (id) => ({ k1: "构图一", k2: "构图二" })[id], (id) => id === "k1");
    expect(refs.requiredAssets).toHaveLength(2);
    expect(refs.requiredAssets.find((a) => a.nodeId === "k1")).toMatchObject({ label: "构图一", kind: "composition", hasImage: true });
    expect(refs.requiredAssets.find((a) => a.nodeId === "k2")).toMatchObject({ label: "构图二", kind: "composition", hasImage: false });
    expect(refs.missingAssets).toBe(1);
  });
});

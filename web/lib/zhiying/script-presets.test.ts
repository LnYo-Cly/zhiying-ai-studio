import { describe, expect, it } from "vitest";
import { SCRIPT_PRESET_TOP8, draftFromPreset, presetById } from "./script-presets";
import { buildPresetDocPrompt, SCRIPT_DOC_SECTIONS } from "./script-doc";

describe("SCRIPT_PRESET_TOP8", () => {
  it("恰好 8 个预设，id 唯一", () => {
    expect(SCRIPT_PRESET_TOP8).toHaveLength(8);
    expect(new Set(SCRIPT_PRESET_TOP8.map((p) => p.id)).size).toBe(8);
  });

  it("每个预设含完整默认参数（受众/角色/时代/看点/画风/集数）", () => {
    for (const preset of SCRIPT_PRESET_TOP8) {
      expect(preset.title.trim()).not.toBe("");
      expect(preset.audience.trim()).not.toBe("");
      expect(preset.protagonist.trim()).not.toBe("");
      expect(preset.era.trim()).not.toBe("");
      expect(preset.hooks.trim()).not.toBe("");
      expect(preset.artStyle.trim()).not.toBe("");
      expect(preset.episodes).toBeGreaterThan(0);
    }
  });

  it("presetById 命中与 miss", () => {
    expect(presetById("xuanhuan-nixi")?.title).toBe("玄幻修仙逆袭");
    expect(presetById("nope")).toBeUndefined();
  });
});

describe("draftFromPreset", () => {
  it("拷贝默认值且与注册表对象解耦", () => {
    const preset = SCRIPT_PRESET_TOP8[0];
    const draft = draftFromPreset(preset);
    expect(draft).toEqual({
      audience: preset.audience,
      protagonist: preset.protagonist,
      era: preset.era,
      hooks: preset.hooks,
      artStyle: preset.artStyle,
      episodes: preset.episodes,
    });
    draft.audience = "改写";
    expect(preset.audience).not.toBe("改写");
  });
});

describe("buildPresetDocPrompt", () => {
  it("组装结构化参数 → 设定文档 prompt（含全部分节名）", () => {
    const preset = presetById("chongsheng-fuchou")!;
    const draft = { ...draftFromPreset(preset), hooks: "自定义看点", episodes: 12 };
    const prompt = buildPresetDocPrompt({
      genre: preset.title,
      audience: draft.audience,
      protagonist: draft.protagonist,
      era: draft.era,
      hooks: draft.hooks,
      artStyle: draft.artStyle,
      episodes: draft.episodes,
      fusionGenre: "都市怪谈悬疑",
    });
    expect(prompt).toContain(`题材：${preset.title}`);
    expect(prompt).toContain("核心看点：自定义看点");
    expect(prompt).toContain("集数：12 集");
    expect(prompt).toContain("融合题材：都市怪谈悬疑");
    for (const section of SCRIPT_DOC_SECTIONS) {
      expect(prompt).toContain(`## ${section}`);
    }
  });

  it("无融合题材时不出现该行", () => {
    const prompt = buildPresetDocPrompt({
      genre: "仙门团宠日常",
      audience: "a",
      protagonist: "b",
      era: "c",
      hooks: "d",
      artStyle: "e",
      episodes: 20,
    });
    expect(prompt).not.toContain("融合题材");
  });
});

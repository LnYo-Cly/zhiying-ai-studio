import { describe, expect, test } from "vitest";
import {
  buildCharacterAssetMetadata,
  buildCharacterPrompt,
  CHARACTER_STUDIO_NAV,
  CHARACTER_STUDIO_SECTIONS,
  normalizeStyling,
  stylingPromptClauses,
  voiceBindingLabel,
  voicePointerOf,
} from "./character-studio";

describe("CHARACTER_STUDIO_SECTIONS", () => {
  test("五个导航分区与 LibTV 造型工作室一致，voice 区不产 prompt", () => {
    expect(CHARACTER_STUDIO_NAV.map((s) => s.label)).toEqual([
      "脸部精修", "脸部&身体特征", "身材塑形", "服装造型", "音色音调",
    ]);
    expect(CHARACTER_STUDIO_NAV.map((s) => s.id)).toEqual(["face", "features", "body", "costume", "voice"]);
    // voice 是绑定面板，不进 prompt 词表
    expect(CHARACTER_STUDIO_SECTIONS.map((s) => s.id)).toEqual(["face", "features", "body", "costume"]);
  });

  test("字段 key 全局唯一（selections 按 key 存）", () => {
    const keys = CHARACTER_STUDIO_SECTIONS.flatMap((s) => s.fields.map((f) => f.key));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("buildCharacterPrompt", () => {
  test("参数短语按声明序拼装，含性格/外貌/尾句", () => {
    const prompt = buildCharacterPrompt({
      name: "林晚",
      personality: "冷静克制",
      appearance: "长发",
      styling: {
        selections: { face_shape: "melon", eyes: "phoenix", outfit: "hanfu", face_details: ["beauty_mark", "dimples"] },
        extra: "",
      },
    });
    expect(prompt).toBe(
      "角色设定图：林晚。性格气质：冷静克制。外貌基础：长发。瓜子脸，丹凤眼，美人痣，酒窝，古风汉服。角色立绘设定图，精致五官细节，纯色简洁背景，影视级角色设计",
    );
  });

  test("自由文本（眼角美人痣）原样拼在参数短语之后", () => {
    const prompt = buildCharacterPrompt({
      name: "阿离",
      styling: { selections: { eyes: "almond" }, extra: "眼角美人痣" },
    });
    expect(prompt).toContain("杏眼，眼角美人痣");
  });

  test("空参数/空名回落，未知 value 被忽略", () => {
    const prompt = buildCharacterPrompt({
      styling: { selections: { eyes: "not-a-real-option", unknown_field: "x" }, extra: "  " },
    });
    expect(prompt).toBe("角色设定图：角色。角色立绘设定图，精致五官细节，纯色简洁背景，影视级角色设计");
  });

  test("multi 保序，单选只取一个值", () => {
    expect(stylingPromptClauses({
      selections: { accessories: ["earrings", "glasses"], makeup: "bold" },
      extra: "",
    })).toEqual(["浓妆", "耳环", "眼镜"]);
  });
});

describe("normalizeStyling", () => {
  test("旧数据/非对象回落默认；非法 selection 被过滤", () => {
    expect(normalizeStyling(undefined)).toEqual({ selections: {}, extra: "" });
    expect(normalizeStyling(null)).toEqual({ selections: {}, extra: "" });
    expect(normalizeStyling({ selections: { eyes: "almond", bad: 5, list: ["a", 1, "b"] }, extra: 7 }))
      .toEqual({ selections: { eyes: "almond", list: ["a", "b"] }, extra: "" });
  });
});

describe("buildCharacterAssetMetadata", () => {
  test("metadata 含 CharacterCard 反序列化字段 + 造型快照", () => {
    const meta = buildCharacterAssetMetadata({
      name: "林晚",
      appearance: "",
      personality: "冷静",
      styling: { selections: { eyes: "phoenix" }, extra: "眼角美人痣" },
      prompt: "角色设定图：林晚。…",
      previewAssetId: "asset_img1",
      voice: { modelId: "local-chatterbox", voice: "alloy" },
      nodeId: "node_c1",
    });
    // toCharacter（library-asset-api）直接读的键
    expect(meta.name).toBe("林晚");
    expect(meta.visualIdentity).toBe("丹凤眼，眼角美人痣");
    expect(meta.referenceImageIds).toEqual({ front: "ref_asset_img1" });
    expect(meta.voice).toEqual({ provider: "custom", voiceId: "alloy", notes: "local-chatterbox" });
    // 再编辑回读键
    expect(meta.styling).toEqual({ selections: { eyes: "phoenix" }, extra: "眼角美人痣" });
    expect(meta.previewAssetId).toBe("asset_img1");
    expect(meta.nodeId).toBe("node_c1");
    expect(meta.source).toBe("character-studio");
  });

  test("无预览/无音色不产悬空引用", () => {
    const meta = buildCharacterAssetMetadata({
      name: "x", appearance: "", personality: "", prompt: "p",
      styling: { selections: {}, extra: "" },
    });
    expect(meta.referenceImageIds).toBeUndefined();
    expect(meta.voice).toBeUndefined();
  });
});

describe("voice helpers", () => {
  test("voicePointerOf 优先音名、次克隆资产，空绑定不产指针", () => {
    expect(voicePointerOf({ voice: "nova" })).toEqual({ provider: "custom", voiceId: "nova", notes: undefined });
    expect(voicePointerOf({ referenceAssetId: "asset_a1" })).toEqual({ provider: "custom", voiceId: "asset_a1", notes: undefined });
    expect(voicePointerOf(undefined)).toBeUndefined();
    expect(voicePointerOf({})).toBeUndefined();
  });

  test("voiceBindingLabel 三段摘要", () => {
    expect(voiceBindingLabel({ modelId: "local-chatterbox", voice: "alloy", referenceAssetId: "a1" }))
      .toBe("local-chatterbox · alloy · 克隆参考音频");
    expect(voiceBindingLabel(undefined)).toBe("");
  });
});

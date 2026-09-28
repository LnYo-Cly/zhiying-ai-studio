import { describe, expect, it } from "vitest";
import {
  OPTIMIZE_MODES,
  buildOptimizeBody,
  compatibleReferences,
  defaultOptimizeMode,
} from "./prompt-optimizer";

describe("prompt-optimizer", () => {
  it("声明五种优化方式且 reference 需要参考素材", () => {
    expect(OPTIMIZE_MODES.map((mode) => mode.id)).toEqual([
      "expand", "refine", "style", "model-adapt", "reference",
    ]);
    expect(OPTIMIZE_MODES.find((mode) => mode.id === "reference")?.needsReferences).toBe(true);
  });

  it("空提示词默认扩展想法，有内容默认精修", () => {
    expect(defaultOptimizeMode("")).toBe("expand");
    expect(defaultOptimizeMode("   ")).toBe("expand");
    expect(defaultOptimizeMode("一个女孩在天台")).toBe("refine");
  });

  it("参考素材按目标生成类型过滤", () => {
    const references = [
      { kind: "image", title: "定妆照" },
      { kind: "video", title: "样片" },
      { kind: "audio", title: "配乐" },
      { kind: "text", title: "剧本" },
    ];
    expect(compatibleReferences(references, "image").map((r) => r.kind)).toEqual(["image", "text"]);
    expect(compatibleReferences(references, "video").map((r) => r.kind)).toEqual(["image", "video", "text"]);
    expect(compatibleReferences(references, "audio").map((r) => r.kind)).toEqual(["audio", "text"]);
    expect(compatibleReferences(references, "text").map((r) => r.kind)).toEqual(["text"]);
  });

  it("参考素材上限 8 条", () => {
    const references = Array.from({ length: 12 }, (_, i) => ({ kind: "image", title: `图${i}` }));
    expect(compatibleReferences(references, "video")).toHaveLength(8);
  });

  it("空提示词不组装请求", () => {
    expect(buildOptimizeBody({ prompt: "  ", mode: "expand", generationMode: "image" })).toBeNull();
  });

  it("reference 模式没有相容参考时不组装请求", () => {
    expect(buildOptimizeBody({
      prompt: "让角色跑起来", mode: "reference", generationMode: "text",
      references: [{ kind: "image", title: "定妆照" }],
    })).toBeNull();
    expect(buildOptimizeBody({
      prompt: "让角色跑起来", mode: "reference", generationMode: "video",
      references: [{ kind: "image", title: "定妆照", ordinal: 1 }],
    })).not.toBeNull();
  });

  it("请求体只携带类型相容且有标题的参考", () => {
    const body = buildOptimizeBody({
      prompt: "雨夜追逐",
      mode: "reference",
      generationMode: "video",
      targetModel: "seedance-2",
      optimizeModelId: "agnes-2.5-flash",
      references: [
        { kind: "image", title: "主角", ordinal: 1 },
        { kind: "audio", title: "环境音" },
        { kind: "video", title: "" },
      ],
    });
    expect(body?.references).toEqual([{ kind: "image", title: "主角", ordinal: 1, slot: undefined }]);
    expect(body?.targetModel).toBe("seedance-2");
    expect(body?.optimizeModelId).toBe("agnes-2.5-flash");
  });

  it("无参考时省略 references 字段", () => {
    const body = buildOptimizeBody({ prompt: "海边日出", mode: "expand", generationMode: "image" });
    expect(body?.references).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";

import {
  buildConfigNodeDraft,
  configModalityLabel,
  configRunBlockReason,
  configSettingsLabel,
  parseConfigParams,
  parseSkillSnapshot,
  readConfigParams,
  readSkillSnapshot,
  serializeConfigParams,
  serializeSkillSnapshot,
  skillContextText,
  skillSnapshotFromCatalog,
  type ConfigNodeParams,
} from "./skill-config-nodes";
import type { WorkflowNode } from "./workflow-types";

function makeNode(content?: WorkflowNode["content"]): WorkflowNode {
  return {
    id: "node_cfg1",
    kind: "config",
    title: "生成配置",
    subtitle: "",
    summary: "",
    detail: "",
    tags: [],
    metrics: [],
    actions: [],
    preview: { kind: "text", text: "", caption: "生成配置" },
    box: { x: 0, y: 0, width: 300, height: 200 },
    status: "default",
    config: {},
    content,
  };
}

const baseConfigParams: ConfigNodeParams = {
  prompt: "",
  references: [],
  image: {},
  video: {},
};

describe("parseSkillSnapshot", () => {
  it("无 data 或缺 name 时返回 null（空态）", () => {
    expect(parseSkillSnapshot(undefined)).toBeNull();
    expect(parseSkillSnapshot({})).toBeNull();
    expect(parseSkillSnapshot({ name: "  " })).toBeNull();
  });

  it("解析全字段快照", () => {
    const snapshot = parseSkillSnapshot({
      skillId: "sk_1",
      name: "拉片分镜",
      category: "分析",
      description: "拆解影片结构",
      template: "按三幕拆解：{{input}}",
      outputVersion: "2.1",
      tags: ["分镜", "分析"],
      iconAssetId: "asset_icon_1",
      priceCredits: 12,
    });
    expect(snapshot).toEqual({
      skillId: "sk_1",
      name: "拉片分镜",
      category: "分析",
      description: "拆解影片结构",
      template: "按三幕拆解：{{input}}",
      outputVersion: "2.1",
      tags: ["分镜", "分析"],
      iconAssetId: "asset_icon_1",
      priceCredits: 12,
    });
  });

  it("skillId 缺省回落 id 再回落 name；version 别名可读", () => {
    expect(parseSkillSnapshot({ id: "sk_2", name: "x" })?.skillId).toBe("sk_2");
    expect(parseSkillSnapshot({ name: "x" })?.skillId).toBe("x");
    expect(parseSkillSnapshot({ name: "x", version: "1.0" })?.outputVersion).toBe("1.0");
  });

  it("非法 tags 条目被过滤", () => {
    const snapshot = parseSkillSnapshot({ name: "x", tags: ["a", 1, "", null, "b"] });
    expect(snapshot?.tags).toEqual(["a", "b"]);
  });
});

describe("readSkillSnapshot", () => {
  it("只认 kind=skill 的 content", () => {
    const skillNode = makeNode({ kind: "skill", data: { name: "拉片" } });
    expect(readSkillSnapshot(skillNode)?.name).toBe("拉片");
    const textNode = makeNode({ kind: "text", body: "hello" });
    expect(readSkillSnapshot(textNode)).toBeNull();
    expect(readSkillSnapshot(makeNode(undefined))).toBeNull();
  });
});

describe("serializeSkillSnapshot", () => {
  it("与 parse 互逆，空字段不落盘", () => {
    const snapshot = skillSnapshotFromCatalog({
      id: "sk_9",
      name: "文生图大师",
      description: "  ",
      category: "图像",
    });
    const data = serializeSkillSnapshot(snapshot);
    expect(data).toEqual({ skillId: "sk_9", name: "文生图大师", category: "图像" });
    expect(parseSkillSnapshot(data)).toEqual(snapshot);
  });
});

describe("skillContextText", () => {
  it("拼接名称/分类/描述/模板/标签为下游文本上下文", () => {
    const text = skillContextText({
      skillId: "sk_1",
      name: "拉片分镜",
      category: "分析",
      description: "拆解影片结构",
      template: "按三幕拆解",
      outputVersion: "2.1",
      tags: ["分镜"],
    });
    expect(text).toBe("技能：拉片分镜\n分类：分析\n拆解影片结构\n按三幕拆解\n标签：分镜");
  });

  it("仅有名称时退化为单行", () => {
    expect(skillContextText({ skillId: "s", name: "空技能", tags: [] })).toBe("技能：空技能");
  });
});

describe("parseConfigParams", () => {
  it("空 data 返回默认参数", () => {
    const params = parseConfigParams(undefined);
    expect(params).toEqual({ prompt: "", references: [], image: {}, video: {} });
  });

  it("白名单外 modality / generationType 被丢弃", () => {
    const params = parseConfigParams({ modality: "3d", generationType: "not-a-type" });
    expect(params.modality).toBeUndefined();
    expect(params.generationType).toBeUndefined();
  });

  it("解析 modality/modelId/prompt/references/image/video/draft/lastSubmission", () => {
    const params = parseConfigParams({
      modality: "video",
      modelId: "seedance-pro",
      generationType: "first-last-frame",
      prompt: "雨夜街头",
      draft: true,
      draftModelId: "seedance-lite",
      references: [
        { referenceId: "r1", sourceNodeId: "node_a", sourceNodeKind: "image", slot: "first-frame", ordinal: 1 },
        { bad: true },
      ],
      image: { ratio: "16:9", resolution: "2k", count: 4, referenceStrength: 60 },
      video: { ratio: "9:16", quality: "1080p", durationSeconds: 10, generateAudio: false, count: 2 },
      lastSubmission: { submissionId: "sub_1", status: "failed", error: "超时" },
    });
    expect(params.modality).toBe("video");
    expect(params.modelId).toBe("seedance-pro");
    expect(params.generationType).toBe("first-last-frame");
    expect(params.draft).toBe(true);
    expect(params.draftModelId).toBe("seedance-lite");
    expect(params.references).toHaveLength(1);
    expect(params.references[0]).toMatchObject({
      referenceId: "r1",
      sourceNodeId: "node_a",
      sourceNodeKind: "image",
      slot: "first-frame",
      ordinal: 1,
    });
    expect(params.image).toEqual({ ratio: "16:9", resolution: "2k", count: 4, referenceStrength: 60 });
    expect(params.video).toEqual({ ratio: "9:16", quality: "1080p", durationSeconds: 10, generateAudio: false, count: 2 });
    expect(params.lastSubmission).toEqual({ submissionId: "sub_1", status: "failed", error: "超时" });
  });

  it("非法 image/video 字段被丢弃", () => {
    const params = parseConfigParams({
      modality: "image",
      image: { ratio: "", resolution: "8k", count: 3, referenceStrength: "high" },
      video: { quality: "8k", durationSeconds: "10", generateAudio: "yes", count: 8 },
    });
    expect(params.image).toEqual({});
    expect(params.video).toEqual({});
  });
});

describe("readConfigParams / serializeConfigParams", () => {
  it("非 config content 返回默认参数", () => {
    expect(readConfigParams(makeNode(undefined))).toEqual(baseConfigParams);
    expect(readConfigParams(makeNode({ kind: "skill", data: { name: "x" } }))).toEqual(baseConfigParams);
  });

  it("序列化与解析互逆", () => {
    const params: ConfigNodeParams = {
      modality: "image",
      modelId: "gpt-image-2",
      prompt: "海报主视觉",
      references: [
        { referenceId: "r1", sourceNodeId: "node_a", sourceNodeKind: "text", slot: "text", ordinal: 1 },
      ],
      image: { ratio: "3:4", count: 2 },
      video: {},
    };
    const roundTripped = parseConfigParams(serializeConfigParams(params));
    expect(roundTripped).toEqual(params);
  });
});

describe("configRunBlockReason", () => {
  it("未选模式被阻断", () => {
    expect(configRunBlockReason(baseConfigParams)).toBe("未选择生成模式");
  });

  it("有模式但无提示词且无引用被阻断", () => {
    expect(configRunBlockReason({ ...baseConfigParams, modality: "image" })).toBe("缺少提示词或引用输入");
  });

  it("提示词或引用任一即可运行；模型缺省不阻断", () => {
    expect(configRunBlockReason({ ...baseConfigParams, modality: "image", prompt: "画一张海报" })).toBeNull();
    expect(
      configRunBlockReason({
        ...baseConfigParams,
        modality: "video",
        references: [{ referenceId: "r1", sourceNodeId: "node_a", sourceNodeKind: "image", slot: "first-frame", ordinal: 1 }],
      }),
    ).toBeNull();
  });
});

describe("buildConfigNodeDraft", () => {
  it("无模态返回 null", () => {
    expect(buildConfigNodeDraft(makeNode(), baseConfigParams, "proj_1")).toBeNull();
  });

  it("image 模式草稿经 buildComposerDraft 组装：nodeId/modality/参数默认值合并", () => {
    const node = makeNode({ kind: "config", data: { modality: "image" } });
    const params: ConfigNodeParams = {
      modality: "image",
      modelId: "gpt-image-2",
      prompt: "海报主视觉",
      references: [],
      image: { count: 4 },
      video: {},
    };
    const draft = buildConfigNodeDraft(node, params, "proj_1");
    expect(draft).not.toBeNull();
    expect(draft?.schemaVersion).toBe("1");
    expect(draft?.nodeId).toBe("node_cfg1");
    expect(draft?.nodeKind).toBe("image");
    expect(draft?.modality).toBe("image");
    expect(draft?.operation).toBe("generate");
    expect(draft?.modelId).toBe("gpt-image-2");
    expect(draft?.parameters.image).toMatchObject({ ratio: "Auto", resolution: "1k", count: 4 });
    expect(draft?.parameters.video).toBeUndefined();
  });

  it("video 模式带 generationType 与 video 参数；草稿模式标 draft/正片模型", () => {
    const params: ConfigNodeParams = {
      modality: "video",
      modelId: "seedance-pro",
      generationType: "first-last-frame",
      prompt: "",
      references: [{ referenceId: "r1", sourceNodeId: "node_a", sourceNodeKind: "image", slot: "first-frame", ordinal: 1 }],
      image: {},
      video: { durationSeconds: 8 },
      draft: true,
      draftModelId: "seedance-lite",
    };
    const draft = buildConfigNodeDraft(makeNode(), params, "proj_1");
    expect(draft?.parameters.generationType).toBe("first-last-frame");
    expect(draft?.parameters.video).toMatchObject({ durationSeconds: 8, quality: "480p" });
    expect(draft?.parameters.draft).toBe(true);
    expect(draft?.parameters.finalModelId).toBe("seedance-pro");
    expect(draft?.modelId).toBe("seedance-lite");
    expect(draft?.references).toHaveLength(1);
  });
});

describe("configModalityLabel / configSettingsLabel", () => {
  it("模式标签与缺省文案", () => {
    expect(configModalityLabel("image")).toBe("图片");
    expect(configModalityLabel(undefined)).toBe("未设置");
  });

  it("图片参数摘要与 Composer settingsLabel 同形", () => {
    const label = configSettingsLabel({
      ...baseConfigParams,
      modality: "image",
      image: { ratio: "9:16", resolution: "2k", count: 2 },
    });
    expect(label).toBe("9:16 · 2K · 2张");
  });

  it("视频草稿模式摘要压最低清晰度并标记草稿", () => {
    const label = configSettingsLabel({
      ...baseConfigParams,
      modality: "video",
      draft: true,
      video: { ratio: "16:9", durationSeconds: 5, count: 2 },
    });
    expect(label).toBe("草稿 · 16:9 · 480P · 5s · 2条");
  });
});

import { expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { CreativeCatalogItem } from "@/lib/zhiying/creative-catalog-api";
import {
  buildComposerDraft,
  DEFAULT_IMAGE_SETTINGS,
  DEFAULT_VIDEO_SETTINGS,
  DRAFT_VIDEO_QUALITY,
  IMAGE_RATIOS,
  IMAGE_RESOLUTIONS,
  imageOptions,
  mergeComposerSettingsIntoContent,
  pickDraftModel,
  seedImageSettings,
  seedVideoSettings,
} from "./node-local-composer-types";

function nodeOf(kind: "image" | "video" | "audio" | "text") {
  const created = addWorkflowNode(createEmptyWorkflow(), kind, { x: 0, y: 0 });
  return created.workflow.nodes.find((node) => node.id === created.nodeId)!;
}

function draftArgs(overrides: Partial<Parameters<typeof buildComposerDraft>[0]> = {}) {
  return {
    node: nodeOf("image"),
    modality: "image" as const,
    prompt: "雨夜街头",
    references: [],
    modelId: "image-model",
    genType: "text-to-video" as const,
    imageSettings: DEFAULT_IMAGE_SETTINGS,
    videoSettings: DEFAULT_VIDEO_SETTINGS,
    advanced: { autoValidateAssets: true, autoLinkReferences: true },
    markOn: false,
    marks: [],
    pickableNodes: [],
    modelIgnoresSize: false,
    ...overrides,
  };
}

function model(id: string, providerId: string, creditCost?: number): ModelCatalogItem {
  return {
    id,
    modality: "video",
    providerId,
    protocol: "provider_native",
    displayName: id,
    supportsVision: true,
    supportsTools: false,
    enabled: true,
    creditCost,
  };
}

test("composer settings reach the submission payload unchanged (G12)", () => {
  const draft = buildComposerDraft(draftArgs({
    imageSettings: { ratio: "9:16", resolution: "2k", count: 4, referenceStrength: 72 },
  }));
  expect(draft.parameters.image).toMatchObject({ ratio: "9:16", resolution: "2k", count: 4, referenceStrength: 72 });
  expect(draft.modelId).toBe("image-model");
});

test("workbench tool id 随 draft.parameters 提交，旧目录字段不受影响", () => {
  const tool = { id: "cat_wb_cutout", kind: "workbench_tool", name: "一键净底" } as CreativeCatalogItem;
  const draft = buildComposerDraft(draftArgs({ selectedWorkbenchTool: tool }));
  expect(draft.parameters.workbenchToolId).toBe("cat_wb_cutout");
  expect(draft.parameters.styleId).toBeUndefined();
});

test("video settings reach the payload: ratio, quality, duration, audio, count", () => {
  const draft = buildComposerDraft(draftArgs({
    node: nodeOf("video"),
    modality: "video",
    genType: "image-to-video",
    videoSettings: { ratio: "9:16", quality: "1080p", durationSeconds: 8, generateAudio: false, count: 2 },
  }));
  expect(draft.parameters.generationType).toBe("image-to-video");
  expect(draft.parameters.video).toEqual({ ratio: "9:16", quality: "1080p", durationSeconds: 8, generateAudio: false, count: 2 });
});

test("pickDraftModel selects the lowest-cost same-provider enabled model", () => {
  const catalog = [
    model("video-hd", "prov_a", 30),
    model("video-lite", "prov_a", 4),
    model("video-mid", "prov_a", 12),
    model("other-provider", "prov_b", 1),
  ];
  const pick = pickDraftModel(catalog, catalog[0]);
  expect(pick?.id).toBe("video-lite");
});

test("pickDraftModel falls back to the cheapest enabled model across providers", () => {
  const catalog = [model("video-hd", "prov_a", 30), model("other-cheap", "prov_b", 2)];
  const missing = { ...catalog[0], providerId: "prov_z" };
  expect(pickDraftModel(catalog, missing)?.id).toBe("other-cheap");
  // 全部无价数据时按 id 确定性兜底。
  const priceless = [model("zeta", "prov_a"), model("alpha", "prov_a")];
  expect(pickDraftModel(priceless, priceless[0])?.id).toBe("alpha");
});

test("draft mode routes through the draft model at the lowest quality and records the final intent (G14)", () => {
  const draft = buildComposerDraft(draftArgs({
    node: nodeOf("video"),
    modality: "video",
    modelId: "video-hd",
    videoSettings: { ratio: "16:9", quality: "1080p", durationSeconds: 7, generateAudio: true, count: 1 },
    draftMode: true,
    draftModelId: "video-lite",
  }));
  expect(draft.modelId).toBe("video-lite");
  expect(draft.parameters.draft).toBe(true);
  expect(draft.parameters.draftMode).toBe(true);
  expect(draft.parameters.finalModelId).toBe("video-hd");
  expect(draft.parameters.finalQuality).toBe("1080p");
  expect((draft.parameters.video as { quality: string }).quality).toBe(DRAFT_VIDEO_QUALITY);
  expect((draft.parameters.video as { ratio: string }).ratio).toBe("16:9");
});

test("non-draft submissions carry no draft fields", () => {
  const draft = buildComposerDraft(draftArgs({ node: nodeOf("video"), modality: "video" }));
  expect(draft.parameters.draft).toBeUndefined();
  expect(draft.parameters.draftMode).toBeUndefined();
  expect(draft.parameters.finalModelId).toBeUndefined();
  expect(draft.parameters.finalQuality).toBeUndefined();
});

test("visualAnchors injects deduplicated constraints into prompt and records visualAnchorIds", () => {
  const draft = buildComposerDraft(draftArgs({
    prompt: "雨夜回头",
    visualAnchors: [
      { id: "anchor:c1", kind: "character", label: "林晚", constraintText: "角色「林晚」外貌锁定：黑长直、红风衣" },
    ],
  }));
  expect(draft.prompt).toBe("视觉锚点：角色「林晚」外貌锁定：黑长直、红风衣\n雨夜回头");
  expect(draft.parameters.visualAnchorIds).toEqual(["anchor:c1"]);
});

test("面板/@ 参数改动落 content：图片节点写画幅/清晰度/张数/参考强度", () => {
  const content = mergeComposerSettingsIntoContent(undefined, "image", {
    imageSettings: { ratio: "4:3", resolution: "2k", count: 4, referenceStrength: 66 },
  });
  expect(content).toMatchObject({ kind: "image", ratio: "4:3", resolution: "2k", count: 4, referenceStrength: 66 });
});

test("参数改动落 content：视频节点写 settings 与生成类型，保留既有字段", () => {
  const content = mergeComposerSettingsIntoContent({ kind: "video", prompt: "雨夜", settings: { durationSeconds: 5 } }, "video", {
    videoSettings: { ratio: "9:16", quality: "1080p", durationSeconds: 8, generateAudio: false, count: 2 },
    genType: "image-to-video",
  });
  expect(content).toMatchObject({
    kind: "video",
    prompt: "雨夜",
    generationType: "image-to-video",
    settings: { ratio: "9:16", quality: "1080p", durationSeconds: 8, generateAudio: false, count: 2 },
  });
});

test("参数补丁只改对应模态：图片节点收到视频补丁时 content 原样返回", () => {
  const image = { kind: "image" as const, prompt: "原提示词", ratio: "16:9" };
  expect(mergeComposerSettingsIntoContent(image, "image", { videoSettings: DEFAULT_VIDEO_SETTINGS })).toBe(image);
});

test("Composer 打开按 content 回填图片参数（重开面板不再显示默认值）", () => {
  const node = {
    ...nodeOf("image"),
    content: { kind: "image" as const, ratio: "4:3", resolution: "2k" as const, count: 4 as const, referenceStrength: 70 },
  };
  expect(seedImageSettings(node)).toEqual({ ratio: "4:3", resolution: "2k", count: 4, referenceStrength: 70, ratioSource: "user" });
});

test("Composer 打开按 content 回填视频参数，非法清晰度回落默认", () => {
  const node = {
    ...nodeOf("video"),
    content: { kind: "video" as const, settings: { ratio: "4:3", quality: "bogus", durationSeconds: 9, generateAudio: false, count: 2 } },
  };
  expect(seedVideoSettings(node)).toEqual({ ratio: "4:3", quality: "720p", durationSeconds: 9, generateAudio: false, count: 2 });
});

test("未提交过参数的节点按默认值回填", () => {
  expect(seedImageSettings(nodeOf("image"))).toMatchObject(DEFAULT_IMAGE_SETTINGS);
  expect(seedVideoSettings(nodeOf("video"))).toMatchObject(DEFAULT_VIDEO_SETTINGS);
});

test("图片参数弹层选项按模型 parameterSchema.image 出，未声明回落默认", () => {
  const agnes = { composerCapabilities: { parameterSchema: { image: { ratio: { enum: ["Auto", "21:9"] }, resolution: { enum: ["1k", "3k", "4k"] } } } } } as unknown as ModelCatalogItem;
  expect(imageOptions(agnes)).toEqual({ ratios: ["Auto", "21:9"], resolutions: ["1k", "4k"] });
  expect(imageOptions(undefined)).toEqual({ ratios: IMAGE_RATIOS, resolutions: IMAGE_RESOLUTIONS });
});

test("单批多张支持 count = 3：回填、落 content 与草稿参数一致", () => {
  const imageNode = {
    ...nodeOf("image"),
    content: { kind: "image" as const, ratio: "4:3", resolution: "2k" as const, count: 3, referenceStrength: 70 },
  };
  expect(seedImageSettings(imageNode)).toMatchObject({ count: 3 });
  const videoNode = {
    ...nodeOf("video"),
    content: { kind: "video" as const, settings: { ratio: "4:3", quality: "720p" as const, durationSeconds: 9, generateAudio: false, count: 3 } },
  };
  expect(seedVideoSettings(videoNode)).toMatchObject({ count: 3 });

  const content = mergeComposerSettingsIntoContent(undefined, "image", {
    imageSettings: { ratio: "4:3", resolution: "2k", count: 3, ratioSource: "user" },
  });
  expect(content).toMatchObject({ kind: "image", ratio: "4:3", resolution: "2k", count: 3, ratioSource: "user" });

  const draft = buildComposerDraft(draftArgs({
    imageSettings: { ratio: "4:3", resolution: "2k", count: 3, ratioSource: "user" },
  }));
  expect(draft.parameters.image).toMatchObject({ ratio: "4:3", resolution: "2k", count: 3 });
  expect((draft.parameters.image as Record<string, unknown>).ratioSource).toBeUndefined();
});

test("旧节点已有显式比例且无 ratioSource 时按用户锁定处理；Auto 保持自动跟随", () => {
  const manual = { ...nodeOf("image"), content: { kind: "image" as const, ratio: "9:16", count: 1 as const } };
  expect(seedImageSettings(manual).ratioSource).toBe("user");
  const auto = { ...nodeOf("image"), content: { kind: "image" as const, ratio: "Auto", count: 1 as const } };
  expect(seedImageSettings(auto).ratioSource).toBeUndefined();
});

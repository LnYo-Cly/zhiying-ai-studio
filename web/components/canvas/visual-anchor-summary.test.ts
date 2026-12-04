import { describe, expect, test } from "vitest";
import type { CreativeCatalogItem } from "@/lib/zhiying/creative-catalog-api";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { buildStyleLockSummary } from "./composer-style-lock";
import { getPreviewUrl, withMaterialAndAnchors } from "./composer-reference-utils";
import type { ComposerReferenceCard } from "./composer-reference-cards";
import { buildVisualAnchors, composeAnchoredPrompt, type VisualAnchorItem } from "./visual-anchor-summary";

function makeStyle(overrides: Partial<CreativeCatalogItem> = {}): CreativeCatalogItem {
  return {
    id: "style_noir",
    kind: "style_preset",
    name: "霓虹胶片",
    previewUri: "https://cdn.example/noir.jpg",
    promptPayload: { promptFragment: "冷蓝高对比，雨夜反光胶片颗粒" },
    authorId: "u1",
    authorName: "tester",
    commercial: false,
    tags: ["电影", "暗调"],
    sortRank: 1,
    usageCount: 10,
    status: "published",
    favorited: false,
    ...overrides,
  };
}

function makeRef(overrides: Partial<ComposerReferenceCard> = {}): ComposerReferenceCard {
  return {
    referenceId: "edge:e1",
    sourceNodeId: "node_1",
    sourceNodeKind: "image",
    edgeId: "e1",
    slot: "reference",
    ordinal: 1,
    sourceTitle: "参考图",
    sourceKindLabel: "图片",
    tokenLabel: "图片1",
    ...overrides,
  };
}

describe("buildStyleLockSummary", () => {
  test("extracts promptFragment and previewUri from style preset", () => {
    const summary = buildStyleLockSummary(makeStyle());
    expect(summary).toEqual({
      id: "style:style_noir",
      label: "霓虹胶片",
      previewUrl: "https://cdn.example/noir.jpg",
      constraintText: "画风锁定「霓虹胶片」：冷蓝高对比，雨夜反光胶片颗粒",
    });
  });

  test("falls back to tags or bare label when promptFragment is missing", () => {
    const withTags = buildStyleLockSummary(makeStyle({ promptPayload: {}, tags: ["水墨", "古风"] }));
    expect(withTags?.constraintText).toBe("画风锁定「霓虹胶片」：水墨 / 古风");

    const bare = buildStyleLockSummary(makeStyle({ promptPayload: {}, tags: [] }));
    expect(bare?.constraintText).toBe("画风锁定「霓虹胶片」");
    expect(buildStyleLockSummary(null)).toBeNull();
  });
});

describe("buildVisualAnchors", () => {
  test("builds structured anchors from character, scene, image reference, and style lock while skipping text/audio", () => {
    const charNode = {
      id: "node_char",
      kind: "character",
      title: "女主角色卡",
      preview: { caption: "", text: "", assets: [] },
      content: {
        kind: "character",
        profile: {
          name: "林晚",
          appearance: "黑长直、红色长风衣、左耳银色耳骨夹",
          personality: "冷静",
          voiceRef: "",
          referenceImages: ["https://cdn.example/linwan-ref.png"],
          previewUrl: "https://cdn.example/linwan-portrait.png",
        },
      },
    } as unknown as WorkflowNode;

    const sceneNode = {
      id: "node_scene",
      kind: "scene",
      title: "天台场景",
      preview: { caption: "", text: "", assets: [] },
      content: {
        kind: "scene",
        profile: {
          location: "旧城天台",
          timeOfDay: "深夜",
          lighting: "霓虹逆光",
          mood: "潮湿压抑",
          referenceImages: ["https://cdn.example/rooftop.png"],
        },
      },
    } as unknown as WorkflowNode;

    const refs: ComposerReferenceCard[] = [
      makeRef({ referenceId: "edge:c1", sourceNodeId: "node_char", nodeKind: "character", sourceTitle: "女主角色卡" }),
      // Duplicate edge to the same character node must be deduplicated
      makeRef({ referenceId: "edge:c2", sourceNodeId: "node_char", nodeKind: "character", sourceTitle: "女主角色卡" }),
      makeRef({ referenceId: "edge:s1", sourceNodeId: "node_scene", nodeKind: "scene", sourceTitle: "天台场景" }),
      makeRef({ referenceId: "edge:i1", sourceNodeId: "node_img", sourceNodeKind: "image", nodeKind: "image", sourceTitle: "构图参考", previewUrl: "https://cdn.example/comp.png", note: "保持机位仰拍" }),
      makeRef({ referenceId: "edge:t1", sourceNodeId: "node_txt", sourceNodeKind: "text", nodeKind: "text", sourceTitle: "剧本正文" }),
      makeRef({ referenceId: "edge:a1", sourceNodeId: "node_aud", sourceNodeKind: "audio", nodeKind: "audio", sourceTitle: "配音" }),
    ];

    const anchors = buildVisualAnchors({
      references: refs,
      nodes: [charNode, sceneNode],
      selectedStyle: makeStyle(),
    });

    expect(anchors.map((a) => ({ kind: a.kind, label: a.label }))).toEqual([
      { kind: "character", label: "林晚" },
      { kind: "scene", label: "旧城天台" },
      { kind: "ref", label: "构图参考" },
      { kind: "style", label: "霓虹胶片" },
    ]);
    expect(anchors[0]?.previewUrl).toBe("https://cdn.example/linwan-portrait.png");
    expect(anchors[0]?.constraintText).toBe("角色「林晚」外貌锁定：黑长直、红色长风衣、左耳银色耳骨夹");
    expect(anchors[1]?.previewUrl).toBe("https://cdn.example/rooftop.png");
    expect(anchors[1]?.constraintText).toBe("场景「旧城天台」环境锁定：深夜，霓虹逆光，潮湿压抑");
    expect(anchors[2]?.constraintText).toBe("视觉参考「构图参考」：保持机位仰拍");
    expect(anchors[3]?.constraintText).toBe("画风锁定「霓虹胶片」：冷蓝高对比，雨夜反光胶片颗粒");

    // getPreviewUrl also resolves character/scene covers consistently
    expect(getPreviewUrl(charNode)).toBe("https://cdn.example/linwan-portrait.png");
    expect(getPreviewUrl(sceneNode)).toBe("https://cdn.example/rooftop.png");
  });

  test("supports inline 1-line string styleLock", () => {
    const anchors = buildVisualAnchors({ references: [], styleLock: "赛博水墨，低饱和蓝金" });
    expect(anchors).toHaveLength(1);
    expect(anchors[0]).toMatchObject({
      kind: "style",
      constraintText: "画风锁定：赛博水墨，低饱和蓝金",
    });
  });
});

describe("composeAnchoredPrompt", () => {
  const anchors: VisualAnchorItem[] = [
    { id: "anchor:c1", kind: "character", label: "林晚", constraintText: "角色「林晚」外貌锁定：黑长直、红色风衣" },
    { id: "style:noir", kind: "style", label: "霓虹胶片", constraintText: "画风锁定「霓虹胶片」：冷蓝高对比" },
  ];

  test("prepends deduplicated anchor constraints ahead of basePrompt", () => {
    const result = composeAnchoredPrompt("雨夜巷口回头看镜头", anchors);
    expect(result).toBe("视觉锚点：角色「林晚」外貌锁定：黑长直、红色风衣；画风锁定「霓虹胶片」：冷蓝高对比\n雨夜巷口回头看镜头");
  });

  test("does not duplicate when prompt already contains the constraint or character appearance", () => {
    const alreadyWritten = "林晚穿着黑长直、红色风衣走在雨夜巷口";
    const result = composeAnchoredPrompt(alreadyWritten, anchors);
    expect(result).toBe("视觉锚点：画风锁定「霓虹胶片」：冷蓝高对比\n林晚穿着黑长直、红色风衣走在雨夜巷口");
  });

  test("is idempotent across repeated invocations and returns untouched prompt with no anchors", () => {
    const once = composeAnchoredPrompt("雨夜街头", anchors);
    const twice = composeAnchoredPrompt(once, anchors);
    expect(twice).toBe(once);
    expect(composeAnchoredPrompt("独白画面", [])).toBe("独白画面");
    expect(composeAnchoredPrompt(undefined, [])).toBeUndefined();
  });

  test("deduplicates repeated anchors in the activeAnchors list", () => {
    const result = composeAnchoredPrompt("推镜头", [anchors[0]!, { ...anchors[0]!, id: "anchor:c2" }]);
    expect(result).toBe("视觉锚点：角色「林晚」外貌锁定：黑长直、红色风衣\n推镜头");
  });

  test("withMaterialAndAnchors composes material summary and visual anchors cleanly", () => {
    const prompt = withMaterialAndAnchors("林晚抬头望天", [
      { sourceNodeId: "node_char", sourceNodeKind: "image", sourceTitle: "林晚定妆照" },
    ], [anchors[0]!]);
    expect(prompt).toBe("素材：图片「林晚定妆照」\n视觉锚点：角色「林晚」外貌锁定：黑长直、红色风衣\n林晚抬头望天");
  });
});

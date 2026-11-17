import { describe, expect, test } from "vitest";

import {
  inferReferenceImageRatio,
  reconcileReferenceImageRatio,
  type RatioReference,
} from "./reference-image-ratio";

const allowed = ["Auto", "16:9", "4:3", "1:1", "3:4", "9:16"] as const;

function reference(sourceNodeId: string): RatioReference {
  return { sourceNodeKind: "image", sourceNodeId };
}

function imageNode(width?: number, height?: number, ratio?: string) {
  return { id: "node_image", kind: "image", content: { kind: "image", width, height, ratio } };
}

describe("inferReferenceImageRatio", () => {
  test("非标横图按对数宽高比距离取最接近的同方向比例", () => {
    // 1500×1000 = 3:2，4:3 比 16:9 更近；竖图 3:4 距离远，不应误配。
    expect(inferReferenceImageRatio({
      references: [reference("node_image")],
      pickableNodes: [imageNode(1500, 1000)],
      allowedRatios: allowed,
    })).toBe("4:3");
  });

  test("非标竖图取最接近的竖图比例", () => {
    expect(inferReferenceImageRatio({
      references: [reference("node_image")],
      pickableNodes: [imageNode(1000, 1600)],
      allowedRatios: allowed,
    })).toBe("9:16");
  });

  test("方图取 1:1", () => {
    expect(inferReferenceImageRatio({
      references: [reference("node_image")],
      pickableNodes: [imageNode(1200, 1200)],
      allowedRatios: allowed,
    })).toBe("1:1");
  });

  test("源节点已记录精确允许比例时直接采用，不看像素尺寸", () => {
    expect(inferReferenceImageRatio({
      references: [reference("node_image")],
      pickableNodes: [imageNode(1600, 900, "3:4")],
      allowedRatios: allowed,
    })).toBe("3:4");
  });

  test("无图片引用或无法推断时返回 null", () => {
    expect(inferReferenceImageRatio({ references: [], pickableNodes: [], allowedRatios: allowed })).toBeNull();
    expect(inferReferenceImageRatio({
      references: [reference("node_image")],
      pickableNodes: [imageNode()],
      allowedRatios: allowed,
    })).toBeNull();
  });

  test("节点无尺寸时回退到资产库宽高", () => {
    expect(inferReferenceImageRatio({
      references: [reference("node_image")],
      pickableNodes: [{ id: "node_image", kind: "image", content: { kind: "image", assetIds: ["asset_1"] } }],
      assetLibrary: { referenceImages: [{ id: "asset_1", width: 1000, height: 1600 }] },
      allowedRatios: allowed,
    })).toBe("9:16");
  });
});

describe("reconcileReferenceImageRatio", () => {
  test("用户手选比例不会被参考图覆盖", () => {
    expect(reconcileReferenceImageRatio(
      { ratio: "9:16", ratioSource: "user" },
      "16:9",
      allowed,
    )).toBeNull();
  });

  test("未锁定比例时跟随参考图，并标记来源", () => {
    expect(reconcileReferenceImageRatio(
      { ratio: "Auto", ratioSource: "default" },
      "16:9",
      allowed,
    )).toEqual({ ratio: "16:9", ratioSource: "reference" });
  });

  test("移除参考图后 reference 来源回退 Auto", () => {
    expect(reconcileReferenceImageRatio(
      { ratio: "16:9", ratioSource: "reference" },
      null,
      allowed,
    )).toEqual({ ratio: "Auto", ratioSource: "default" });
  });

  test("用户手选比例不被新模型支持时回退 Auto", () => {
    expect(reconcileReferenceImageRatio(
      { ratio: "21:9", ratioSource: "user" },
      null,
      allowed,
    )).toEqual({ ratio: "Auto", ratioSource: "default" });
  });
});

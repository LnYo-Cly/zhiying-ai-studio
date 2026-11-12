/** @vitest-environment jsdom */
// 图片悬浮工具条动作串 → window 事件协议：transform|/view-create|/edit-prompt|。
import { afterEach, describe, expect, test, vi } from "vitest";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { dispatchMediaToolbarAction } from "./node-media-toolbar-actions";

function imageNode(assetIds?: string[]): WorkflowNode {
  return {
    id: "node_img" as WorkflowNode["id"],
    kind: "image",
    title: "图",
    subtitle: "",
    summary: "",
    detail: "",
    tags: [],
    metrics: [],
    actions: [],
    preview: { kind: "image", assets: [] },
    box: { x: 0, y: 0, width: 350, height: 350 },
    status: "success",
    config: {},
    content: { kind: "image", url: "https://cdn/a.png", assetIds },
  };
}

const hooks = { onInpaint: () => undefined, onExpand: () => true };

function capture(type: string) {
  const seen: CustomEvent[] = [];
  const listener = (e: Event) => seen.push(e as CustomEvent);
  window.addEventListener(type, listener);
  return { seen, release: () => window.removeEventListener(type, listener) };
}

afterEach(() => vi.restoreAllMocks());

describe("dispatchMediaToolbarAction — 本地变换", () => {
  test("transform|slice|{…} → zhiying:image-transform 带解析后的参数", () => {
    const cap = capture("zhiying:image-transform");
    dispatchMediaToolbarAction(imageNode(), `transform|slice|${JSON.stringify({ cols: 3, rows: 3 })}`, hooks);
    expect(cap.seen).toHaveLength(1);
    expect(cap.seen[0].detail).toEqual({ nodeId: "node_img", op: "slice", params: { cols: 3, rows: 3 } });
    cap.release();
  });

  test("transform|crop 参数里 JSON 损坏 → params 空对象不抛错", () => {
    const cap = capture("zhiying:image-transform");
    dispatchMediaToolbarAction(imageNode(), "transform|crop|{broken", hooks);
    expect(cap.seen[0].detail).toEqual({ nodeId: "node_img", op: "crop", params: {} });
    cap.release();
  });
});

describe("dispatchMediaToolbarAction — 查看节点派生", () => {
  test("view-create|panorama|cylindrical → kind+projection 入 detail", () => {
    const cap = capture("zhiying:view-node-create");
    dispatchMediaToolbarAction(imageNode(), "view-create|panorama|cylindrical", hooks);
    expect(cap.seen[0].detail).toEqual({ nodeId: "node_img", kind: "panorama", projection: "cylindrical" });
    cap.release();
  });

  test("view-create|compare 无 projection", () => {
    const cap = capture("zhiying:view-node-create");
    dispatchMediaToolbarAction(imageNode(), "view-create|compare", hooks);
    expect(cap.seen[0].detail).toEqual({ nodeId: "node_img", kind: "compare", projection: undefined });
    cap.release();
  });
});

describe("dispatchMediaToolbarAction — 模型编辑（composer-edit 真链路）", () => {
  test("edit-prompt|relight 有资产 → composer-edit 预填提示词", () => {
    const cap = capture("zhiying:composer-edit");
    dispatchMediaToolbarAction(imageNode(["asset_1"]), "edit-prompt|relight", hooks);
    expect(cap.seen[0].detail.nodeId).toBe("node_img");
    expect(cap.seen[0].detail.sourceAssetIds).toEqual(["asset_1"]);
    expect(cap.seen[0].detail.preset).toContain("打光");
    cap.release();
  });

  test("edit-prompt|* 未知 key 静默拒绝", () => {
    const cap = capture("zhiying:composer-edit");
    dispatchMediaToolbarAction(imageNode(["asset_1"]), "edit-prompt|bogus", hooks);
    expect(cap.seen).toHaveLength(0);
    cap.release();
  });

  test("无资产 → canvas-banner 说明未入库，不发 composer-edit", () => {
    const edit = capture("zhiying:composer-edit");
    const banner = capture("zhiying:canvas-banner");
    dispatchMediaToolbarAction(imageNode(), "edit-prompt|relight", hooks);
    expect(edit.seen).toHaveLength(0);
    expect(banner.seen[0].detail.message).toContain("尚未入库");
    edit.release();
    banner.release();
  });
});

describe("dispatchMediaToolbarAction — Y11a K2 编辑副本", () => {
  test("edit-copy → zhiying:image-edit-copy 事件（不触发生成）", () => {
    const cap = capture("zhiying:image-edit-copy");
    dispatchMediaToolbarAction(imageNode(), "edit-copy", hooks);
    expect(cap.seen).toHaveLength(1);
    expect(cap.seen[0].detail).toEqual({ nodeId: "node_img" });
    cap.release();
  });
});

describe("dispatchMediaToolbarAction — 头条文本动作", () => {
  test("text-download/text-expand 经 hooks 回调卡片", () => {
    const onDownloadText = vi.fn();
    const onExpandText = vi.fn();
    dispatchMediaToolbarAction(imageNode(), "text-download", { ...hooks, onDownloadText, onExpandText });
    expect(onDownloadText).toHaveBeenCalledTimes(1);
    dispatchMediaToolbarAction(imageNode(), "text-expand", { ...hooks, onDownloadText, onExpandText });
    expect(onExpandText).toHaveBeenCalledTimes(1);
  });
});

describe("dispatchMediaToolbarAction — 视频字幕与送剪辑", () => {
  const videoNode = (videoUrl?: string): WorkflowNode => ({
    ...imageNode(),
    id: "node_vid" as WorkflowNode["id"],
    kind: "video",
    title: "片",
    content: { kind: "video", videoUrl, assetIds: ["asset_v"] },
  });

  test("subtitle 有视频 → onSubtitle 开 dialog；无视频静默", () => {
    const onSubtitle = vi.fn();
    dispatchMediaToolbarAction(videoNode("https://cdn/a.mp4"), "subtitle", { ...hooks, onSubtitle });
    expect(onSubtitle).toHaveBeenCalledTimes(1);
    dispatchMediaToolbarAction(videoNode(), "subtitle", { ...hooks, onSubtitle });
    expect(onSubtitle).toHaveBeenCalledTimes(1);
  });

  test("to-timeline 有视频 → zhiying:video-to-timeline；无视频不发", () => {
    const cap = capture("zhiying:video-to-timeline");
    dispatchMediaToolbarAction(videoNode("https://cdn/a.mp4"), "to-timeline", hooks);
    expect(cap.seen[0].detail).toEqual({ nodeId: "node_vid" });
    dispatchMediaToolbarAction(videoNode(), "to-timeline", hooks);
    expect(cap.seen).toHaveLength(1);
    cap.release();
  });
});

describe("dispatchMediaToolbarAction — 视频提取音频", () => {
  const audioVideoNode = (videoUrl?: string, assetIds?: string[]): WorkflowNode => ({
    ...imageNode(),
    id: "node_vid" as WorkflowNode["id"],
    kind: "video",
    title: "片",
    content: { kind: "video", videoUrl, assetIds },
  });

  test("有视频+资产 → zhiying:video-extract-audio 带 assetId", () => {
    const cap = capture("zhiying:video-extract-audio");
    dispatchMediaToolbarAction(audioVideoNode("https://cdn/a.mp4", ["asset_v"]), "extract-audio", hooks);
    expect(cap.seen[0].detail).toEqual({ nodeId: "node_vid", assetId: "asset_v" });
    cap.release();
  });

  test("未入库 → banner 不发事件；无视频静默", () => {
    const cap = capture("zhiying:video-extract-audio");
    const banner = capture("zhiying:canvas-banner");
    dispatchMediaToolbarAction(audioVideoNode("https://cdn/a.mp4"), "extract-audio", hooks);
    expect(cap.seen).toHaveLength(0);
    expect(banner.seen[0].detail.message).toContain("尚未入库");
    dispatchMediaToolbarAction(audioVideoNode(), "extract-audio", hooks);
    expect(cap.seen).toHaveLength(0);
    expect(banner.seen).toHaveLength(1);
    cap.release();
    banner.release();
  });
});

import assert from "node:assert/strict";
import { test } from "vitest";

import { applyComposerParamRef, buildOutputMentionItems, buildParamMentionItems, buildParamSummaryItem } from "./composer-mention-sources";
import { buildMentionOptions, type ImageSettings, type VideoSettings } from "./node-local-composer-types";
import type { VideoGenerationType, WorkflowNode } from "@/lib/zhiying/workflow-model";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";

const node = (partial: Partial<WorkflowNode> & { id: string; title: string }): WorkflowNode => ({ preview: { assets: [] }, ...partial } as WorkflowNode);

const model = (id: string, displayName: string): ModelCatalogItem => ({ id, displayName, enabled: true, modality: "video" } as ModelCatalogItem);

test("@参数:video 模态出画幅/清晰度/时长/类型/音频/模型预设", () => {
  const items = buildParamMentionItems({
    modality: "video",
    models: [model("m1", "Seedance Pro")],
    generationTypes: [{ value: "text-to-video", label: "文生视频" }],
  });
  const labels = items.map((item) => item.label);
  assert.ok(labels.includes("画幅·16:9"));
  assert.ok(labels.includes("清晰度·1080P"));
  assert.ok(labels.includes("时长·5s"));
  assert.ok(labels.includes("类型·文生视频"));
  assert.ok(labels.includes("音频·开") && labels.includes("音频·关"));
  assert.ok(labels.includes("模型·Seedance Pro"));
  assert.ok(items.every((item) => item.refClass === "param" && item.param));
});

test("@参数:image 模态出画幅/清晰度/张数，无视频专属项", () => {
  const items = buildParamMentionItems({ modality: "image" });
  const keys = items.map((item) => item.param?.key);
  assert.ok(keys.includes("ratio") && keys.includes("resolution") && keys.includes("count"));
  assert.ok(!keys.includes("duration") && !keys.includes("genType"));
});

test("@参数摘要:默认折叠行展示当前生效值，自身不产生 param ref", () => {
  const summary = buildParamSummaryItem({
    modality: "image",
    imageSettings: { ratio: "4:3", resolution: "1k", count: 1 },
  });
  assert.ok(summary);
  assert.equal(summary.id, "param:summary");
  assert.equal(summary.paramSummary, true);
  assert.equal(summary.param, undefined);
  assert.equal(summary.label, "画幅 4:3 · 清晰度 1K · 张数 1");

  const video = buildParamSummaryItem({
    modality: "video",
    videoSettings: { ratio: "16:9", quality: "720p", durationSeconds: 5, generateAudio: true, count: 1 },
  });
  assert.equal(video?.label, "画幅 16:9 · 清晰度 720P · 5s · 音频开");
  assert.equal(buildParamSummaryItem({ modality: "text" }), null, "非图片/视频模态不出摘要");
});

test("@参数分组后仍能选中提交:摘要不吞枚举，选中枚举值写回设置", () => {
  const imageSettings: ImageSettings = { ratio: "Auto", resolution: "1k", count: 1 };
  const source = { modality: "image", imageSettings };
  assert.ok(buildParamSummaryItem(source));
  // 折叠只影响展示：全部可选参数仍在候选里
  const ratio = buildParamMentionItems(source).find((item) => item.id === "param:ratio:4:3");
  assert.ok(ratio?.param);
  let next = imageSettings;
  applyComposerParamRef(ratio.param, { imageSettings, setImageSettings: (value) => { next = value; } });
  assert.equal(next.ratio, "4:3");
});

test("参数落设置:@画幅·9:16 写入 imageSettings，@时长·10s 写入 videoSettings", () => {
  const imageSettings: ImageSettings = { ratio: "Auto", resolution: "1k", count: 1 };
  const videoSettings: VideoSettings = { ratio: "16:9", quality: "720p", durationSeconds: 5, generateAudio: true, count: 1 };
  let nextImage = imageSettings; let nextVideo = videoSettings; let modelId = ""; let genType = "";
  const sinks = {
    imageSettings, videoSettings,
    setImageSettings: (v: typeof imageSettings) => { nextImage = v; },
    setVideoSettings: (v: typeof videoSettings) => { nextVideo = v; },
    onSwitchModel: (id: string) => { modelId = id; },
    setGenType: (v: VideoGenerationType) => { genType = v; },
  };
  applyComposerParamRef({ key: "ratio", value: "9:16" }, sinks);
  assert.equal(nextImage.ratio, "9:16");
  assert.equal(nextVideo.ratio, "9:16");
  applyComposerParamRef({ key: "duration", value: "10" }, sinks);
  assert.equal(nextVideo.durationSeconds, 10);
  applyComposerParamRef({ key: "audio", value: "off" }, sinks);
  assert.equal(nextVideo.generateAudio, false);
  applyComposerParamRef({ key: "model", value: "m1" }, sinks);
  assert.equal(modelId, "m1");
  applyComposerParamRef({ key: "genType", value: "image-to-video" }, sinks);
  assert.equal(genType, "image-to-video");
});

test("@生成物:节点产物枚举为多候选项，带 assetId 定位具体候选", () => {
  const nodes = [
    node({
      id: "node_img" as WorkflowNode["id"], title: "海报", kind: "image",
      content: { kind: "image", urls: ["u1", "u2"], assetIds: ["a1", "a2"], url: "u1" } as WorkflowNode["content"],
    }),
    node({
      id: "node_vid" as WorkflowNode["id"], title: "片段", kind: "video",
      content: { kind: "video", videoUrl: "v.mp4", thumbnailUrl: "v.png", assetIds: ["va"] } as WorkflowNode["content"],
    }),
    node({ id: "node_txt" as WorkflowNode["id"], title: "文本", kind: "text" }),
  ];
  const items = buildOutputMentionItems(nodes);
  assert.equal(items.length, 3);
  assert.deepEqual(items[0], {
    id: "output:node_img:0", label: "海报·产物1", kind: "生成物", refClass: "output",
    nodeId: "node_img", previewUrl: "u1", output: { nodeId: "node_img", index: 0, assetId: "a1" },
  });
  assert.equal(items[1].label, "海报·产物2");
  assert.equal(items[1].output?.assetId, "a2");
  assert.equal(items[2].label, "片段·产物", "单产物不带序号");
  assert.equal(items[2].previewUrl, "v.png");
});

test("@四类聚合:buildMentionOptions 组合节点/资产/参数/生成物", () => {
  const nodes = [node({ id: "node_1" as WorkflowNode["id"], title: "场景", kind: "scene" })];
  const library = { referenceImages: [{ id: "ref_1", label: "参考图", uri: "u" }] };
  const params = buildParamMentionItems({ modality: "image" });
  const outputs = buildOutputMentionItems([node({
    id: "node_o" as WorkflowNode["id"], title: "图", kind: "image",
    content: { kind: "image", url: "u0", assetIds: ["a0"] } as WorkflowNode["content"],
  })]);
  const items = buildMentionOptions(nodes, library, [...params, ...outputs]);
  const classes = new Set(items.map((item) => item.refClass));
  assert.deepEqual([...classes].sort(), ["asset", "node", "output", "param"]);
});

import { getImageContentUrls, type WorkflowNode, type VideoGenerationType } from "@/lib/zhiying/workflow-model";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { ComposerMentionItem, ComposerParamKey, ComposerParamRef } from "./composer-mention-extension";
import { IMAGE_RATIOS, VIDEO_RATIOS, VIDEO_QUALITIES, type ImageSettings, type VideoSettings } from "./node-local-composer-types";

/**
 * W2b @引用四类扩展：在 #132 节点/资产之上补「参数预设」「生成物」两类候选。
 * - 参数：生成参数枚举值（画幅/清晰度/张数/时长/类型/音频/模型），label 形如
 *   「画幅·16:9」；选中后 token 进 prompt（模型可见）并落到对应 Composer 设置字段。
 * - 生成物：节点 content 上已物化的生成产物（图片多候选/视频/音频），label 形如
 *   「视频1·产物2」；选中按资产引用（assetId 在时）或节点引用挂到当前 Composer。
 */

export type ComposerParamSource = {
  /** 当前 Composer 模态；task/unknown 只出模型参数。 */
  modality?: string;
  /** 已按模态过滤的可用模型。 */
  models?: ModelCatalogItem[];
  /** 当前模型支持的生成类型（缺省出全量 GEN_TYPES 由调用方传）。 */
  generationTypes?: { value: VideoGenerationType; label: string }[];
  /** 当前生效的图片参数（折叠摘要行展示）。 */
  imageSettings?: ImageSettings;
  /** 当前生效的视频参数（折叠摘要行展示）。 */
  videoSettings?: VideoSettings;
};

const paramItem = (key: ComposerParamKey, value: string, label: string): ComposerMentionItem => ({
  id: `param:${key}:${value}`,
  label,
  kind: "参数",
  refClass: "param",
  param: { key, value },
});

export function buildParamMentionItems(source: ComposerParamSource): ComposerMentionItem[] {
  const items: ComposerMentionItem[] = [];
  const modality = source.modality;
  if (modality === "image") {
    for (const ratio of IMAGE_RATIOS) items.push(paramItem("ratio", ratio, `画幅·${ratio}`));
    for (const res of ["1k", "2k", "4k"] as const) items.push(paramItem("resolution", res, `清晰度·${res.toUpperCase()}`));
    for (const count of [1, 2, 3, 4] as const) items.push(paramItem("count", String(count), `张数·${count}`));
  }
  if (modality === "video") {
    for (const ratio of VIDEO_RATIOS) items.push(paramItem("ratio", ratio, `画幅·${ratio}`));
    for (const quality of VIDEO_QUALITIES) items.push(paramItem("quality", quality, `清晰度·${quality.toUpperCase()}`));
    for (let seconds = 3; seconds <= 10; seconds += 1) items.push(paramItem("duration", String(seconds), `时长·${seconds}s`));
    for (const type of source.generationTypes ?? []) items.push(paramItem("genType", type.value, `类型·${type.label}`));
    items.push(paramItem("audio", "on", "音频·开"), paramItem("audio", "off", "音频·关"));
  }
  if (modality === "audio") {
    // 音频参数面目前只有模型一项。
  }
  for (const model of (source.models ?? []).filter((item) => item.enabled).slice(0, 8)) {
    items.push(paramItem("model", model.id, `模型·${model.displayName}`));
  }
  return items;
}

/**
 * 参数枚举默认折叠成一行摘要（画幅/清晰度/张数…），点开才展开可选项：
 * 只影响 @ 面板的信息密度，选中行为仍走 applyComposerParamRef 既有链路。
 */
export function buildParamSummaryItem(source: ComposerParamSource): ComposerMentionItem | null {
  if (source.modality !== "image" && source.modality !== "video") return null;
  const parts: string[] = [];
  if (source.modality === "image" && source.imageSettings) {
    const { ratio, resolution, count } = source.imageSettings;
    parts.push(`画幅 ${ratio}`, `清晰度 ${resolution.toUpperCase()}`, `张数 ${count}`);
  }
  if (source.modality === "video" && source.videoSettings) {
    const { ratio, quality, durationSeconds, generateAudio } = source.videoSettings;
    parts.push(`画幅 ${ratio}`, `清晰度 ${quality.toUpperCase()}`, `${durationSeconds}s`, `音频${generateAudio ? "开" : "关"}`);
  }
  return {
    id: "param:summary",
    label: parts.join(" · ") || "展开全部参数",
    kind: "参数",
    refClass: "param",
    paramSummary: true,
  };
}

/**
 * 参数预设选中 → 落到 Composer 对应设置字段（token 已随 mention 插入 prompt）。
 * sinks 只传当前 Composer 具备的 setter；不认识的 key/模态安全 no-op。
 */
export function applyComposerParamRef(param: ComposerParamRef, sinks: {
  setImageSettings?: (value: ImageSettings) => void;
  imageSettings?: ImageSettings;
  setVideoSettings?: (value: VideoSettings) => void;
  videoSettings?: VideoSettings;
  setGenType?: (value: VideoGenerationType) => void;
  onSwitchModel?: (modelId: string) => void;
}): void {
  switch (param.key) {
    case "ratio":
      if (sinks.setImageSettings && sinks.imageSettings) sinks.setImageSettings({ ...sinks.imageSettings, ratio: param.value });
      if (sinks.setVideoSettings && sinks.videoSettings) sinks.setVideoSettings({ ...sinks.videoSettings, ratio: param.value });
      return;
    case "resolution":
      if ((param.value === "1k" || param.value === "2k" || param.value === "4k") && sinks.imageSettings)
        sinks.setImageSettings?.({ ...sinks.imageSettings, resolution: param.value });
      return;
    case "quality":
      if ((param.value === "480p" || param.value === "720p" || param.value === "1080p" || param.value === "4k") && sinks.videoSettings)
        sinks.setVideoSettings?.({ ...sinks.videoSettings, quality: param.value });
      return;
    case "count": {
      const count = Number(param.value);
      if (count === 1 || count === 2 || count === 3 || count === 4) {
        if (sinks.setImageSettings && sinks.imageSettings) sinks.setImageSettings({ ...sinks.imageSettings, count });
        if (sinks.setVideoSettings && sinks.videoSettings) sinks.setVideoSettings({ ...sinks.videoSettings, count });
      }
      return;
    }
    case "duration": {
      const seconds = Number(param.value);
      if (Number.isFinite(seconds) && sinks.setVideoSettings && sinks.videoSettings)
        sinks.setVideoSettings({ ...sinks.videoSettings, durationSeconds: seconds });
      return;
    }
    case "genType":
      sinks.setGenType?.(param.value as VideoGenerationType);
      return;
    case "audio":
      if (sinks.setVideoSettings && sinks.videoSettings) sinks.setVideoSettings({ ...sinks.videoSettings, generateAudio: param.value === "on" });
      return;
    case "model":
      sinks.onSwitchModel?.(param.value);
      return;
  }
}

/** 节点 content 上已物化的生成产物枚举为多候选 item；无产物的节点不出项。 */
export function buildOutputMentionItems(nodes: readonly WorkflowNode[]): ComposerMentionItem[] {
  const items: ComposerMentionItem[] = [];
  const push = (node: WorkflowNode, index: number, total: number, previewUrl: string | undefined, assetId?: string) =>
    items.push({
      id: `output:${node.id}:${index}`,
      label: `${node.title}·产物${total > 1 ? index + 1 : ""}`,
      kind: "生成物",
      refClass: "output",
      nodeId: node.id,
      previewUrl,
      output: { nodeId: node.id, index, assetId },
    });
  for (const node of nodes.slice(0, 40)) {
    const content = node.content;
    if (!content) continue;
    if (content.kind === "image") {
      const urls = getImageContentUrls(content.urls);
      if (urls.length) {
        urls.slice(0, 4).forEach((url, index) => push(node, index, urls.length, url, content.assetIds?.[index]));
      } else if (content.url) {
        push(node, 0, 1, content.url, content.assetIds?.[0]);
      }
      continue;
    }
    if (content.kind === "video" && (content.videoUrl || content.thumbnailUrl)) {
      push(node, 0, 1, content.thumbnailUrl ?? content.videoUrl, content.assetIds?.[0]);
      continue;
    }
    if (content.kind === "audio" && content.audioUrl) {
      push(node, 0, 1, undefined, content.assetIds?.[0]);
    }
  }
  return items;
}

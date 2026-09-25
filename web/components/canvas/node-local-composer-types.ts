import type { ComposerDraft, ComposerModality, ComposerReference, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { CreativeCatalogItem } from "@/lib/zhiying/creative-catalog-api";
import {
  getImageContentUrls,
  getTextContentPlainText,
  type WorkflowNode,
  type VideoGenerationType,
} from "@/lib/zhiying/workflow-model";
import { withMaterialSummary } from "./composer-reference-utils";

export type PromptTarget = "image" | "video" | "audio";

export interface ImageSettings {
  ratio: string;
  resolution: "1k" | "2k" | "4k";
  count: 1 | 2 | 4;
  /** 参考强度（图生图遵循度，即梦式 0~100）；undefined = 渠道默认（不透传）。后端归一为 strength 0~1。 */
  referenceStrength?: number;
}

export interface VideoSettings {
  ratio: string;
  quality: "480p" | "720p" | "1080p" | "4k";
  durationSeconds: number;
  generateAudio: boolean;
  count: 1 | 2 | 4;
}

export const DEFAULT_IMAGE_SETTINGS: ImageSettings = { ratio: "Auto", resolution: "1k", count: 1 };

/** 模板/预设节点可声明默认张数（demo「主视觉多方案 4 张」）；合法值外回落默认。 */
export function seedImageSettings(node: { config?: Record<string, unknown> }): ImageSettings {
  const presetCount = Number(node.config?.imageCount);
  return presetCount === 2 || presetCount === 4 ? { ...DEFAULT_IMAGE_SETTINGS, count: presetCount } : DEFAULT_IMAGE_SETTINGS;
}
export const DEFAULT_VIDEO_SETTINGS: VideoSettings = { ratio: "16:9", quality: "720p", durationSeconds: 5, generateAudio: true, count: 1 };
export const IMAGE_RATIOS = ["Auto", "16:9", "9:16", "1:1", "3:4", "4:3"] as const;
export const VIDEO_RATIOS = ["Auto", "16:9", "4:3", "1:1", "3:4", "9:16", "21:9"] as const;
export const VIDEO_QUALITIES = ["480p", "720p", "1080p", "4k"] as const;
/** G14 草稿档：视频参数压到最低清晰度。 */
export const DRAFT_VIDEO_QUALITY: VideoSettings["quality"] = VIDEO_QUALITIES[0];
export const GEN_TYPES: { value: VideoGenerationType; label: string }[] = [
  { value: "text-to-video", label: "文生视频" },
  { value: "image-to-video", label: "图生视频" },
  { value: "first-frame", label: "首帧" },
  { value: "first-last-frame", label: "首尾帧" },
  { value: "multi-reference", label: "多图参考" },
];

export function getComposerModels(models: ModelCatalogItem[], modality: WorkflowNode["kind"]) {
  const enabled = models.filter((model) => model.enabled);
  return enabled.filter((model) => modality === "text"
    ? model.modality === "chat" || model.modality === "text"
    : model.modality === modality);
}

export function getAvailableGenerationTypes(models: ModelCatalogItem[], currentModel: string) {
  const supported = models.find((model) => model.id === currentModel)?.composerCapabilities?.supportedGenerationTypes;
  return supported?.length ? GEN_TYPES.filter((type) => supported.includes(type.value as NonNullable<typeof supported>[number])) : GEN_TYPES;
}

/**
 * G14 草稿模式选模：同 provider、同模态（models 已按模态过滤）里取最低积分成本；
 * 无成本数据时 deterministic 取 id 最小者兜底——不硬编码任何 provider。
 */
export function pickDraftModel(models: ModelCatalogItem[], current?: ModelCatalogItem): ModelCatalogItem | undefined {
  const enabled = models.filter((model) => model.enabled);
  const sameProvider = current ? enabled.filter((model) => model.providerId === current.providerId) : [];
  const pool = sameProvider.length ? sameProvider : enabled;
  const costOf = (model: ModelCatalogItem) => (typeof model.creditCost === "number" ? model.creditCost : Number.POSITIVE_INFINITY);
  return pool.slice().sort((a, b) => costOf(a) - costOf(b) || a.id.localeCompare(b.id))[0];
}

/** 节点 Composer 草稿构建（dec_1DE650D7/CH3）：参数 schema 的单点组装处——
 *  Composer 底栏 popup 与存量 config 卡面共享同一份 settings 类型与字段语义。 */
export function buildComposerDraft(args: {
  node: WorkflowNode;
  projectId?: string;
  modality: ComposerModality;
  prompt: string;
  references: ComposerReference[];
  modelId?: string;
  genType: VideoGenerationType;
  imageSettings: ImageSettings;
  videoSettings: VideoSettings;
  advanced: { autoValidateAssets: boolean; autoLinkReferences: boolean };
  markOn: boolean;
  marks: { referenceId: string; x: number; y: number; w: number; h: number }[];
  selectedEffect?: CreativeCatalogItem | null;
  selectedCamera?: CreativeCatalogItem | null;
  selectedStyle?: CreativeCatalogItem | null;
  pickableNodes: WorkflowNode[];
  modelIgnoresSize: boolean;
  /** G14 草稿模式：走低档模型 + 最低分辨率；payload 记 draft 与正片模型。 */
  draftMode?: boolean;
  draftModelId?: string;
}): Omit<ComposerDraft, "clientRequestId"> {
  const { node, modality } = args;
  const isImage = modality === "image";
  const isVideo = modality === "video";
  const draftMode = args.draftMode === true && isVideo;
  return {
    schemaVersion: "1",
    projectId: args.projectId ?? "local-canvas",
    nodeId: node.id,
    nodeKind: modality,
    modality,
    operation: "generate",
    // G9：入边素材摘要前置一行（类型+标题），显式 @ 引用仍在 references 中。
    prompt: withMaterialSummary(args.prompt, args.references),
    references: args.references,
    modelId: draftMode ? (args.draftModelId ?? args.modelId) : args.modelId,
    parameters: {
      generationType: isVideo ? args.genType : undefined,
      image: isImage
        ? {
            ...(args.modelIgnoresSize ? { count: args.imageSettings.count, referenceStrength: args.imageSettings.referenceStrength } : args.imageSettings),
            // 图生图/编辑源图（edit 路径）：编辑意图优先，否则取引用图片资产
            sourceAssetIds: resolveEditSources(node, args.pickableNodes, args.references),
          }
        : undefined,
      video: isVideo ? (draftMode ? { ...args.videoSettings, quality: DRAFT_VIDEO_QUALITY } : args.videoSettings) : undefined,
      draft: draftMode || undefined,
      finalModelId: draftMode ? args.modelId : undefined,
      finalQuality: draftMode ? args.videoSettings.quality : undefined,
      autoValidateAssets: args.advanced.autoValidateAssets,
      autoLinkReferences: args.advanced.autoLinkReferences,
      marks: args.markOn ? args.marks.map(({ referenceId, x, y, w, h }) => ({ referenceId, x, y, w, h })) : undefined,
      effectId: args.selectedEffect?.id,
      cameraMoveId: args.selectedCamera?.id,
      styleId: args.selectedStyle?.id,
      effectPrompt: args.selectedEffect?.promptPayload?.promptFragment,
      cameraPrompt: args.selectedCamera?.promptPayload?.promptFragment,
      stylePrompt: args.selectedStyle?.promptPayload?.promptFragment,
      workspaceNodes: args.pickableNodes.slice(0, 80).map((item) => ({ id: item.id, title: item.title, kind: item.kind === "image" || item.kind === "video" || item.kind === "audio" ? item.kind : "text" as const })),
    },
  };
}

export function isLocalComposerNode(node: WorkflowNode | null | undefined): node is WorkflowNode {
  if (!node || node.status === "generating") return false;
  return node.kind === "text" || node.kind === "image" || node.kind === "video" || node.kind === "audio";
}

export function isInstructionComposerNode(node: WorkflowNode | null | undefined): node is WorkflowNode {
  if (!node || node.status === "generating") return false;
  return node.kind === "director" || node.kind === "smart-clip" || node.kind === "comfyui";
}

export function isCanvasComposerNode(node: WorkflowNode | null | undefined): node is WorkflowNode {
  return isLocalComposerNode(node) || isInstructionComposerNode(node);
}

export function getComposerPrompt(node: WorkflowNode) {
  if (node.content?.kind === "image" || node.content?.kind === "video") {
    return (node.content as { prompt?: string }).prompt ?? "";
  }
  if (node.content?.kind === "text") return node.content.prompt ?? "";
  if (node.content?.kind === "audio") return (node.content as { text?: string }).text ?? "";
  if (node.kind === "director" || node.kind === "smart-clip" || node.kind === "comfyui") {
    return typeof node.config.instruction === "string" ? node.config.instruction : "";
  }
  return "";
}

export function getTextPreview(node: WorkflowNode) {
  return getTextContentPlainText(node.content?.kind === "text" ? node.content : undefined);
}

export type ComposerModel = ModelCatalogItem;

/** §11.23.2：@ 选择器 = 画布节点 + 个人素材（非已引用卡），选中由父级建引用（双通道）。 */
export function buildMentionOptions(pickableNodes: import("@/lib/zhiying/workflow-model").WorkflowNode[], assetLibrary: { referenceImages?: { id: unknown; label: string; uri?: string }[] } | null | undefined) {
  // 节点预览：图片 content.url / 视频 thumbnailUrl（suggestion 列表缩略图用）。
  const previewOf = (node: import("@/lib/zhiying/workflow-model").WorkflowNode): string | undefined => {
    const c = node.content;
    if (c?.kind === "image") return c.url ?? getImageContentUrls(c.urls)[0];
    if (c?.kind === "video") return c.thumbnailUrl ?? undefined;
    return node.preview.assets?.[0];
  };
  const nodeItems = pickableNodes.slice(0, 40).map((item) => ({ id: item.id, label: item.title, kind: item.kind, nodeId: item.id as string | undefined, assetId: undefined as string | undefined, previewUrl: previewOf(item) }));
  const assetItems = (assetLibrary?.referenceImages ?? []).slice(0, 20).map((asset) => ({ id: String(asset.id), label: asset.label, kind: "image", nodeId: undefined as string | undefined, assetId: String(asset.id), previewUrl: asset.uri }));
  return [...nodeItems, ...assetItems];
}

/** 图生图/编辑源图：编辑意图（config.sourceAssetIds）优先，否则取引用的图片节点资产。 */
export function resolveEditSources(node: { config?: Record<string, unknown> }, pickableNodes: { id: string; content?: { kind: string; assetIds?: string[] } }[], composerReferences: { sourceNodeId: string }[]): string[] {
  const intent = node.config?.sourceAssetIds;
  if (Array.isArray(intent) && intent.length) return intent as string[];
  return pickableNodes
    .filter((item) => item.content?.kind === "image" && composerReferences.some((reference) => reference.sourceNodeId === item.id))
    .map((item) => item.content?.assetIds?.[0])
    .filter((assetId): assetId is string => Boolean(assetId))
    .slice(0, 4);
}

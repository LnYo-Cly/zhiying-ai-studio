import type { CSSProperties } from "react";
import type { ComposerDraft, ComposerModality, ComposerReference, ComposerSubmission, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { CreativeCatalogItem } from "@/lib/zhiying/creative-catalog-api";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import {
  getImageContentUrls,
  getTextContentPlainText,
  nodeCapability,
  type NodeContent,
  type WorkflowNode,
  type WorkflowNodeId,
  type VideoGenerationType,
} from "@/lib/zhiying/workflow-model";
import { withMaterialAndAnchors } from "./composer-reference-utils";
import type { ComposerReferenceCard } from "./composer-reference-cards";
import type { VisualAnchorItem } from "./visual-anchor-summary";
import { isTaskComposerNode } from "./node-task-composer-types";

export type PromptTarget = "image" | "video" | "audio";

export interface NodeLocalComposerProps {
  node: WorkflowNode;
  projectId?: string;
  models: ModelCatalogItem[];
  currentModel: string;
  references?: ComposerReferenceCard[];
  pickableNodes?: WorkflowNode[];
  assetLibrary?: AssetLibrary | null;
  onRemoveReference?: (edgeId: string) => void;
  onAddReferenceFromNode?: (sourceNodeId: WorkflowNodeId) => void;
  /** CMP-01: asset library / character pick → spawn image node + reference edge. */
  onAddReferenceFromAsset?: (item: { assetId: string; label: string; previewUrl?: string }) => void;
  onReferencePickModeChange?: (active: boolean) => void;
  onClose: () => void;
  onOpenTextEditor: () => void;
  onExpandTextEditor?: () => void;
  /** @deprecated Media submission now stays on the current node via Composer v1. */
  onCreateOutput?: (target: PromptTarget, prompt: string) => void;
  onPromptCommit: (prompt: string) => void;
  onSwitchModel: (modelId: string) => void;
  onSubmissionChange?: (submission: ComposerSubmission, prompt: string, draft: Omit<ComposerDraft, "clientRequestId">, options?: { deriveToNewNode?: boolean }) => void;
  /** 可选覆盖：草稿一键升级正片回调；缺省沿用 deriveToNewNode 派生提交链路。 */
  onPromoteDraft?: (draft: Omit<ComposerDraft, "clientRequestId">) => void;
  /** I 引用语法：点引用卡/行内 token → 高亮对应上游节点与边。 */
  onTokenFocus?: (token: { nodeId?: string; edgeId?: string }) => void;
  /** 面板/@ 参数 token 改动 → 宿主落节点 content（content 是打组运行/重试的参数真源）。 */
  onSettingsCommit?: (patch: ComposerSettingsPatch) => void;
  screenWidth?: number;
  style?: CSSProperties;
}

export interface ImageSettings {
  ratio: string;
  resolution: "1k" | "2k" | "4k";
  count: 1 | 2 | 3 | 4;
  /** 参考强度（图生图遵循度，即梦式 0~100）；undefined = 渠道默认（不透传）。后端归一为 strength 0~1。 */
  referenceStrength?: number;
  /** 比例来源：用户手选锁定 / 跟随参考图 / 默认 Auto；旧节点缺省时由显式非 Auto 比例回推 user。 */
  ratioSource?: "default" | "reference" | "user";
}

export interface VideoSettings {
  ratio: string;
  quality: "480p" | "720p" | "1080p" | "4k";
  durationSeconds: number;
  generateAudio: boolean;
  count: 1 | 2 | 3 | 4;
}

export const DEFAULT_IMAGE_SETTINGS: ImageSettings = { ratio: "Auto", resolution: "1k", count: 1 };

/** 模板/预设节点可声明默认张数（demo「主视觉多方案 4 张」）；合法值外回落默认。
 *  已提交过的节点以 content 上的生成参数为准（打组运行/重试都按 content 重建请求）。 */
export function seedImageSettings(node: Pick<WorkflowNode, "config" | "content">): ImageSettings {
  const presetCount = Number(node.config?.imageCount);
  const content = node.content?.kind === "image" ? node.content as ImageContentWithRatioSource : undefined;
  const ratioSource = content?.ratioSource === "user" || content?.ratioSource === "reference" || content?.ratioSource === "default"
    ? content.ratioSource
    : content?.ratio && content.ratio !== "Auto" ? "user" : undefined;
  return {
    ratio: content?.ratio ?? DEFAULT_IMAGE_SETTINGS.ratio,
    resolution: content?.resolution ?? DEFAULT_IMAGE_SETTINGS.resolution,
    count: validCount(content?.count) ? content.count : validCount(presetCount) ? presetCount : DEFAULT_IMAGE_SETTINGS.count,
    referenceStrength: content?.referenceStrength,
    ratioSource,
  };
}

type ImageContentWithRatioSource = Extract<NodeContent, { kind: "image" }> & {
  ratioSource?: ImageSettings["ratioSource"];
};

function validCount(value: unknown): value is ImageSettings["count"] {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

/** 面板/@ 参数改比例：点具体值即用户锁定，点 Auto 恢复自动跟随。 */
export function applyImageRatioChoice(current: ImageSettings, next: ImageSettings): ImageSettings {
  if (next.ratio === current.ratio) return next;
  return { ...next, ratioSource: next.ratio === "Auto" ? "default" : "user" };
}

/** 工作台预设应用到图片参数：只覆盖预设显式声明的字段。 */
export function applyWorkbenchImagePreset(
  current: ImageSettings,
  preset?: { ratio?: string; resolution?: "1k" | "2k" | "4k"; count?: 1 | 2 | 3 | 4 },
): ImageSettings | null {
  if (!preset) return null;
  const next = { ...current };
  if (preset.ratio) { next.ratio = preset.ratio; next.ratioSource = preset.ratio === "Auto" ? "default" : "user"; }
  if (preset.resolution) next.resolution = preset.resolution;
  if (preset.count) next.count = preset.count;
  return next;
}
export const DEFAULT_VIDEO_SETTINGS: VideoSettings = { ratio: "16:9", quality: "720p", durationSeconds: 5, generateAudio: true, count: 1 };
export const IMAGE_RATIOS = ["Auto", "16:9", "9:16", "1:1", "3:4", "4:3"] as const;
export const IMAGE_RESOLUTIONS = ["1k", "2k", "4k"] as const satisfies readonly ImageSettings["resolution"][];
export type ImageOptions = { ratios: readonly string[]; resolutions: readonly ImageSettings["resolution"][] };

/** 模型 parameterSchema.image（composer-generation-v1 §2.1）声明的可选值；未声明的字段回落默认列表。 */
export function imageOptions(model: Pick<ModelCatalogItem, "composerCapabilities"> | undefined): ImageOptions {
  const schema = (model?.composerCapabilities?.parameterSchema as { image?: Record<string, { enum?: unknown }> } | undefined)?.image;
  const allowed = (field: string) => (Array.isArray(schema?.[field]?.enum) ? schema[field].enum as unknown[] : null);
  const ratios = allowed("ratio")?.filter((value): value is string => typeof value === "string");
  const resolutions = allowed("resolution")
    ?.filter((value): value is ImageSettings["resolution"] => (IMAGE_RESOLUTIONS as readonly unknown[]).includes(value));
  return { ratios: ratios ?? IMAGE_RATIOS, resolutions: resolutions ?? IMAGE_RESOLUTIONS };
}
export const VIDEO_RATIOS = ["Auto", "16:9", "4:3", "1:1", "3:4", "9:16", "21:9"] as const;
export const VIDEO_QUALITIES = ["480p", "720p", "1080p", "4k"] as const;
/** G14 草稿档：视频参数压到最低清晰度。 */
export const DRAFT_VIDEO_QUALITY: VideoSettings["quality"] = VIDEO_QUALITIES[0];

/** 已提交过的视频节点以 content.settings 为准；非法/缺失值回落默认。 */
export function seedVideoSettings(node: Pick<WorkflowNode, "content">): VideoSettings {
  const settings = node.content?.kind === "video" ? node.content.settings : undefined;
  const quality = (VIDEO_QUALITIES as readonly string[]).includes(settings?.quality ?? "")
    ? settings!.quality as VideoSettings["quality"]
    : DEFAULT_VIDEO_SETTINGS.quality;
  return {
    ratio: settings?.ratio ?? DEFAULT_VIDEO_SETTINGS.ratio,
    quality,
    durationSeconds: settings?.durationSeconds ?? DEFAULT_VIDEO_SETTINGS.durationSeconds,
    generateAudio: settings?.generateAudio ?? DEFAULT_VIDEO_SETTINGS.generateAudio,
    count: validCount(settings?.count) ? settings.count : DEFAULT_VIDEO_SETTINGS.count,
  };
}
export const GEN_TYPES: { value: VideoGenerationType; label: string }[] = [
  { value: "text-to-video", label: "文生视频" },
  { value: "image-to-video", label: "图生视频" },
  { value: "first-frame", label: "首帧" },
  { value: "first-last-frame", label: "首尾帧" },
  { value: "multi-reference", label: "多图参考" },
];

/** Composer 底栏参数改动（面板/@ 参数 token）：只带本次改动的字段。 */
export type ComposerSettingsPatch = Partial<{
  imageSettings: ImageSettings;
  videoSettings: VideoSettings;
  genType: VideoGenerationType;
}>;

/**
 * Composer 设置改动 → 节点 content 的生成参数。
 *
 * content 是「不打开 Composer」路径（打组运行 / 重试 / 重拍）重建请求的唯一参数来源：
 * 用户在面板或 @ 参数 token 里选的画幅/清晰度/张数只留在 React state 时，这些路径
 * 仍按 content 空值回落默认（实测选 4:3 仍请求 16:9）。此处在改动时同步落 content，
 * 与 buildComposerDraft 的 parameters 同源同形。未涉及的字段不改。
 */
export function mergeComposerSettingsIntoContent(
  content: NodeContent | undefined,
  nodeKind: WorkflowNode["kind"],
  patch: ComposerSettingsPatch,
): NodeContent | undefined {
  if (nodeKind === "image" && patch.imageSettings) {
    const existing = content?.kind === "image" ? content : { kind: "image" as const };
    const { ratio, resolution, count, referenceStrength, ratioSource } = patch.imageSettings;
    return { ...existing, ratio, resolution, count, referenceStrength, ratioSource } as NodeContent;
  }
  if (nodeKind === "video" && (patch.videoSettings || patch.genType)) {
    const existing = content?.kind === "video" ? content : { kind: "video" as const };
    return {
      ...existing,
      generationType: patch.genType ?? existing.generationType,
      settings: patch.videoSettings ? { ...existing.settings, ...patch.videoSettings } : existing.settings,
    };
  }
  return content;
}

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
 *  Composer 底栏 popup 的设置类型与字段语义都从这里出。 */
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
  selectedWorkbenchTool?: CreativeCatalogItem | null;
  pickableNodes: WorkflowNode[];
  modelIgnoresSize: boolean;
  /** G14 草稿模式：走低档模型 + 最低分辨率；payload 记 draft 与正片模型。 */
  draftMode?: boolean;
  draftModelId?: string;
  /** 已启用的视觉参考锚点：去重注入一致性约束并记录锚点 id。 */
  visualAnchors?: readonly VisualAnchorItem[];
}): Omit<ComposerDraft, "clientRequestId"> {
  const { node, modality } = args;
  const isImage = modality === "image";
  const isVideo = modality === "video";
  const draftMode = args.draftMode === true && isVideo;
  const { ratioSource: _ratioSource, ...imageParameters } = args.imageSettings;
  const visualAnchors = args.visualAnchors ?? [];
  return {
    schemaVersion: "1",
    projectId: args.projectId ?? "local-canvas",
    nodeId: node.id,
    nodeKind: modality,
    modality,
    operation: "generate",
    // G9 + 视觉锚点：先按启用锚点去重注入视觉约束，再前置入边素材摘要。
    prompt: withMaterialAndAnchors(args.prompt, args.references, visualAnchors),
    references: args.references,
    modelId: draftMode ? (args.draftModelId ?? args.modelId) : args.modelId,
    parameters: {
      generationType: isVideo ? args.genType : undefined,
      image: isImage
        ? {
            ...(args.modelIgnoresSize ? { count: imageParameters.count, referenceStrength: imageParameters.referenceStrength } : imageParameters),
            // 图生图/编辑源图（edit 路径）：编辑意图优先，否则取引用图片资产
            sourceAssetIds: resolveEditSources(node, args.pickableNodes, args.references),
          }
        : undefined,
      video: isVideo ? (draftMode ? { ...args.videoSettings, quality: DRAFT_VIDEO_QUALITY } : args.videoSettings) : undefined,
      draft: draftMode || undefined,
      draftMode: draftMode || undefined,
      finalModelId: draftMode ? args.modelId : undefined,
      finalQuality: draftMode ? args.videoSettings.quality : undefined,
      visualAnchorIds: visualAnchors.length ? visualAnchors.map((item) => item.id) : undefined,
      autoValidateAssets: args.advanced.autoValidateAssets,
      autoLinkReferences: args.advanced.autoLinkReferences,
      marks: args.markOn ? args.marks.map(({ referenceId, x, y, w, h }) => ({ referenceId, x, y, w, h })) : undefined,
      effectId: args.selectedEffect?.id,
      cameraMoveId: args.selectedCamera?.id,
      styleId: args.selectedStyle?.id,
      workbenchToolId: args.selectedWorkbenchTool?.id,
      effectPrompt: args.selectedEffect?.promptPayload?.promptFragment,
      cameraPrompt: args.selectedCamera?.promptPayload?.promptFragment,
      stylePrompt: args.selectedStyle?.promptPayload?.promptFragment,
      workspaceNodes: args.pickableNodes.slice(0, 80).map((item) => ({ id: item.id, title: item.title, kind: item.kind === "image" || item.kind === "video" || item.kind === "audio" ? item.kind : "text" as const })),
    },
  };
}

export function isLocalComposerNode(node: WorkflowNode | null | undefined): node is WorkflowNode {
  if (!node || node.status === "generating") return false;
  return nodeCapability(node.kind)?.composer === "media";
}

export function isCanvasComposerNode(node: WorkflowNode | null | undefined): node is WorkflowNode {
  return isLocalComposerNode(node) || isTaskComposerNode(node);
}

export function getComposerPrompt(node: WorkflowNode) {
  if (node.content?.kind === "image" || node.content?.kind === "video") {
    return (node.content as { prompt?: string }).prompt ?? "";
  }
  if (node.content?.kind === "text") return node.content.prompt ?? "";
  if (node.content?.kind === "audio") return (node.content as { text?: string }).text ?? "";
  if (nodeCapability(node.kind)?.composer === "task") {
    return typeof node.config.instruction === "string" ? node.config.instruction : "";
  }
  return "";
}

export function getTextPreview(node: WorkflowNode) {
  return getTextContentPlainText(node.content?.kind === "text" ? node.content : undefined);
}

export type ComposerModel = ModelCatalogItem;

/** §11.23.2：@ 选择器 = 画布节点 + 个人素材（非已引用卡），选中由父级建引用（双通道）。
 *  W2b @四类：extraItems 传入参数预设/生成物候选（buildParamMentionItems/buildOutputMentionItems）。 */
export function buildMentionOptions(
  pickableNodes: import("@/lib/zhiying/workflow-model").WorkflowNode[],
  assetLibrary: { referenceImages?: { id: unknown; label: string; uri?: string; notes?: string }[] } | null | undefined,
  extraItems: import("./composer-mention-extension").ComposerMentionItem[] = [],
) {
  // 节点预览：图片 content.url / 视频 thumbnailUrl（suggestion 列表缩略图用）。
  const previewOf = (node: import("@/lib/zhiying/workflow-model").WorkflowNode): string | undefined => {
    const c = node.content;
    if (c?.kind === "image") return c.url ?? getImageContentUrls(c.urls)[0];
    if (c?.kind === "video") return c.thumbnailUrl ?? undefined;
    return node.preview.assets?.[0];
  };
  // 厚行描述：文本节点给正文预览、素材给备注；无数据不伪造。
  const describeOf = (node: import("@/lib/zhiying/workflow-model").WorkflowNode): string | undefined =>
    node.kind === "text" ? getTextPreview(node) || undefined : undefined;
  const nodeItems = pickableNodes.slice(0, 40).map((item) => ({ id: item.id, label: item.title, kind: item.kind, refClass: "node" as const, nodeId: item.id as string | undefined, assetId: undefined as string | undefined, previewUrl: previewOf(item), description: describeOf(item) }));
  const assetItems = (assetLibrary?.referenceImages ?? []).slice(0, 20).map((asset) => ({ id: String(asset.id), label: asset.label, kind: "image", refClass: "asset" as const, nodeId: undefined as string | undefined, assetId: String(asset.id), previewUrl: asset.uri, description: asset.notes || undefined }));
  return [...nodeItems, ...assetItems, ...extraItems];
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

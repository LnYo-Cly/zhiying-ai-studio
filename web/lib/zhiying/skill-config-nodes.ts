import {
  buildComposerDraft,
  DEFAULT_IMAGE_SETTINGS,
  DEFAULT_VIDEO_SETTINGS,
  DRAFT_VIDEO_QUALITY,
  GEN_TYPES,
  type ImageSettings,
  type VideoSettings,
} from "@/components/canvas/node-local-composer-types";
import type {
  ComposerDraft,
  ComposerModality,
  ComposerReference,
} from "@/lib/zhiying/studio-agent/types";
import type { VideoGenerationType, WorkflowNode } from "./workflow-types";

/**
 * skill / config 节点批次私有模型：节点 content.data（NodeContent 最小分支
 * { kind, data }）的解析/序列化，以及 config 参数到 Composer 提交草稿的映射。
 * skill 由技能库插入（registry creatable:false），produces=text——快照只作为
 * 文本上下文喂给下游，自身不发起生成；config 提交复用 buildComposerDraft
 * （参数 schema 单点组装处）+ quote/submit 链路，不另立第二套参数 schema。
 */

// ---- skill 节点：技能快照 ----

/**
 * 技能快照：技能库插入时写入 content.data。目录真源（PortalSkill）只有
 * name/category/description/priceCredits/iconAssetId/available；
 * template/outputVersion/tags 是可选增强字段——缺失不编造、卡面不渲染。
 */
export interface SkillSnapshot {
  skillId: string;
  name: string;
  category?: string;
  description?: string;
  /** 技能模板正文：连接后作为提示词上下文的核心载体。 */
  template?: string;
  /** 模板/输出版本标识（技能库下发时才记录）。 */
  outputVersion?: string;
  tags: string[];
  iconAssetId?: string;
  priceCredits?: number;
}

function asText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

/** content.data → SkillSnapshot；缺 name 视为无快照（空态）。 */
export function parseSkillSnapshot(data: Record<string, unknown> | undefined): SkillSnapshot | null {
  if (!data) return null;
  const name = asText(data.name);
  if (!name) return null;
  const tags = Array.isArray(data.tags)
    ? data.tags.filter((tag): tag is string => typeof tag === "string" && Boolean(tag.trim()))
    : [];
  return {
    skillId: asText(data.skillId) ?? asText(data.id) ?? name,
    name,
    category: asText(data.category),
    description: asText(data.description),
    template: asText(data.template),
    outputVersion: asText(data.outputVersion) ?? asText(data.version),
    tags,
    iconAssetId: asText(data.iconAssetId),
    priceCredits: typeof data.priceCredits === "number" ? data.priceCredits : undefined,
  };
}

/** 从节点读快照；非 skill content 或无快照返回 null。 */
export function readSkillSnapshot(node: Pick<WorkflowNode, "content">): SkillSnapshot | null {
  const content = node.content;
  if (!content || content.kind !== "skill") return null;
  return parseSkillSnapshot(content.data);
}

/** SkillSnapshot → content.data（省略空字段，向后兼容：未识字段不写出）。 */
export function serializeSkillSnapshot(snapshot: SkillSnapshot): Record<string, unknown> {
  const data: Record<string, unknown> = { skillId: snapshot.skillId, name: snapshot.name };
  if (snapshot.category) data.category = snapshot.category;
  if (snapshot.description) data.description = snapshot.description;
  if (snapshot.template) data.template = snapshot.template;
  if (snapshot.outputVersion) data.outputVersion = snapshot.outputVersion;
  if (snapshot.tags.length) data.tags = [...snapshot.tags];
  if (snapshot.iconAssetId) data.iconAssetId = snapshot.iconAssetId;
  if (typeof snapshot.priceCredits === "number") data.priceCredits = snapshot.priceCredits;
  return data;
}

/**
 * 技能库目录条目 → 节点快照。入参用结构类型（与 PortalSkill 同形），
 * 避免 lib 反向依赖 components/agent 层。
 */
export function skillSnapshotFromCatalog(skill: {
  id: string;
  name: string;
  description?: string | null;
  category?: string | null;
  iconAssetId?: string | null;
  priceCredits?: number | null;
}): SkillSnapshot {
  return {
    skillId: skill.id,
    name: skill.name,
    category: skill.category?.trim() || undefined,
    description: skill.description?.trim() || undefined,
    iconAssetId: skill.iconAssetId ?? undefined,
    priceCredits: typeof skill.priceCredits === "number" ? skill.priceCredits : undefined,
    tags: [],
  };
}

/**
 * skill 产出语义（registry produces=text）：下游文本上下文 =
 * 名称/分类/描述/模板/标签的纯文本拼接。没有模板时快照仍提供名称与描述。
 */
export function skillContextText(snapshot: SkillSnapshot): string {
  const lines = [`技能：${snapshot.name}`];
  if (snapshot.category) lines.push(`分类：${snapshot.category}`);
  if (snapshot.description) lines.push(snapshot.description);
  if (snapshot.template) lines.push(snapshot.template);
  if (snapshot.tags.length) lines.push(`标签：${snapshot.tags.join(" / ")}`);
  return lines.join("\n");
}

// ---- config 节点：生成配置参数模型 ----

const CONFIG_MODALITIES: readonly ComposerModality[] = ["text", "image", "video", "audio"];

/**
 * config 节点参数（content.data 持久化）：模式/模型/引用/参数/批量。
 * 字段语义与 Composer 提交面一致，经 buildConfigNodeDraft →
 * buildComposerDraft 单点组装成提交草稿。
 */
export interface ConfigNodeParams {
  /** 生成模式（同 Composer modality）。 */
  modality?: ComposerModality;
  /** 模型目录 id；空时提交按该模式首个启用模型兜底（同 runSelectionGeneration）。 */
  modelId?: string;
  /** 视频生成类型；仅 modality=video 时随提交下发。 */
  generationType?: VideoGenerationType;
  /** 提示词正文；与引用一起构成提交的最小内容（同 isMeaningfulDraft 判定）。 */
  prompt: string;
  /** 引用快照（ComposerReference 同形）；连线派生引用的写回由整合层负责。 */
  references: ComposerReference[];
  /** 图片参数覆盖（ratio/resolution/count=批量/referenceStrength），未写项回落 Composer 默认。 */
  image: Partial<ImageSettings>;
  /** 视频参数覆盖（ratio/quality/durationSeconds/generateAudio/count=批量）。 */
  video: Partial<VideoSettings>;
  /** G14 草稿模式：低档模型试跑，payload 记 draft 与正片模型。 */
  draft?: boolean;
  /** 草稿档模型 id；缺省由提交侧按 provider 最低成本解析。 */
  draftModelId?: string;
  /** 最近一次提交快照（宿主回写后可见；叶子组件自身无写通道）。 */
  lastSubmission?: { submissionId?: string; status?: string; error?: string };
}

function parseReference(raw: unknown): ComposerReference | null {
  const record = (raw ?? {}) as Record<string, unknown>;
  const referenceId = asText(record.referenceId);
  const sourceNodeId = asText(record.sourceNodeId);
  if (!referenceId || !sourceNodeId) return null;
  const kind = asText(record.sourceNodeKind);
  return {
    referenceId,
    sourceNodeId,
    sourceNodeKind: (CONFIG_MODALITIES.includes(kind as ComposerModality) ? kind : "text") as ComposerModality,
    edgeId: asText(record.edgeId),
    slot: (asText(record.slot) ?? "reference") as ComposerReference["slot"],
    ordinal: typeof record.ordinal === "number" ? record.ordinal : 1,
    assetId: asText(record.assetId),
  };
}

function parseImageSettings(raw: unknown): Partial<ImageSettings> {
  const record = (raw ?? {}) as Record<string, unknown>;
  const out: Partial<ImageSettings> = {};
  if (typeof record.ratio === "string" && record.ratio) out.ratio = record.ratio;
  if (record.resolution === "1k" || record.resolution === "2k" || record.resolution === "4k") {
    out.resolution = record.resolution;
  }
  if (record.count === 1 || record.count === 2 || record.count === 4) out.count = record.count;
  if (typeof record.referenceStrength === "number") out.referenceStrength = record.referenceStrength;
  return out;
}

function parseVideoSettings(raw: unknown): Partial<VideoSettings> {
  const record = (raw ?? {}) as Record<string, unknown>;
  const out: Partial<VideoSettings> = {};
  if (typeof record.ratio === "string" && record.ratio) out.ratio = record.ratio;
  if (record.quality === "480p" || record.quality === "720p" || record.quality === "1080p" || record.quality === "4k") {
    out.quality = record.quality;
  }
  if (typeof record.durationSeconds === "number") out.durationSeconds = record.durationSeconds;
  if (typeof record.generateAudio === "boolean") out.generateAudio = record.generateAudio;
  if (record.count === 1 || record.count === 2 || record.count === 4) out.count = record.count;
  return out;
}

function parseLastSubmission(raw: unknown): ConfigNodeParams["lastSubmission"] {
  const record = (raw ?? {}) as Record<string, unknown>;
  const submissionId = asText(record.submissionId);
  const status = asText(record.status);
  const error = asText(record.error);
  if (!submissionId && !status && !error) return undefined;
  return { submissionId, status, error };
}

/** content.data → ConfigNodeParams；未识/非法字段回落默认，不抛错（旧文档兼容）。 */
export function parseConfigParams(data: Record<string, unknown> | undefined): ConfigNodeParams {
  const record = data ?? {};
  const modality = CONFIG_MODALITIES.includes(record.modality as ComposerModality)
    ? (record.modality as ComposerModality)
    : undefined;
  const generationType = GEN_TYPES.some((type) => type.value === record.generationType)
    ? (record.generationType as VideoGenerationType)
    : undefined;
  return {
    modality,
    modelId: asText(record.modelId),
    generationType,
    prompt: typeof record.prompt === "string" ? record.prompt : "",
    references: Array.isArray(record.references)
      ? record.references.map(parseReference).filter((ref): ref is ComposerReference => ref !== null)
      : [],
    image: parseImageSettings(record.image),
    video: parseVideoSettings(record.video),
    draft: record.draft === true || undefined,
    draftModelId: asText(record.draftModelId),
    lastSubmission: parseLastSubmission(record.lastSubmission),
  };
}

/** 从节点读 config 参数；非 config content 一律返回默认参数。 */
export function readConfigParams(node: Pick<WorkflowNode, "content">): ConfigNodeParams {
  const content = node.content;
  return parseConfigParams(content && content.kind === "config" ? content.data : undefined);
}

/** ConfigNodeParams → content.data（省略空字段；references/image/video 始终落盘以便回读）。 */
export function serializeConfigParams(params: ConfigNodeParams): Record<string, unknown> {
  const data: Record<string, unknown> = {
    prompt: params.prompt,
    references: params.references.map((ref) => ({ ...ref })),
    image: { ...params.image },
    video: { ...params.video },
  };
  if (params.modality) data.modality = params.modality;
  if (params.modelId) data.modelId = params.modelId;
  if (params.generationType) data.generationType = params.generationType;
  if (params.draft) data.draft = true;
  if (params.draftModelId) data.draftModelId = params.draftModelId;
  if (params.lastSubmission) data.lastSubmission = { ...params.lastSubmission };
  return data;
}

const CONFIG_MODALITY_LABELS: Record<ComposerModality, string> = {
  text: "文本",
  image: "图片",
  video: "视频",
  audio: "音频",
};

export function configModalityLabel(modality?: ComposerModality): string {
  return modality ? CONFIG_MODALITY_LABELS[modality] : "未设置";
}

/** 参数摘要（对齐 Composer 底栏 settingsLabel 的字段与顺序）。 */
export function configSettingsLabel(params: ConfigNodeParams): string {
  if (params.modality === "image") {
    const s = { ...DEFAULT_IMAGE_SETTINGS, ...params.image };
    return `${s.ratio} · ${s.resolution.toUpperCase()} · ${s.count}张`;
  }
  if (params.modality === "video") {
    const s = { ...DEFAULT_VIDEO_SETTINGS, ...params.video };
    const quality = (params.draft ? DRAFT_VIDEO_QUALITY : s.quality).toUpperCase();
    const count = s.count > 1 ? ` · ${s.count}条` : "";
    return `${params.draft ? "草稿 · " : ""}${s.ratio} · ${quality} · ${s.durationSeconds}s${count}`;
  }
  if (params.modality === "audio") return "文本转语音";
  if (params.modality === "text") return "文本生成";
  return "未配置参数";
}

/**
 * 运行阻断原因（null = 可提交）。与 useComposerGeneration 的 isMeaningfulDraft
 * 同一条判定：提示词或引用至少其一；模型缺省走目录兜底解析，不是阻断项。
 */
export function configRunBlockReason(params: ConfigNodeParams): string | null {
  if (!params.modality) return "未选择生成模式";
  if (!params.prompt.trim() && params.references.length === 0) return "缺少提示词或引用输入";
  return null;
}

/**
 * config → Composer 草稿：复用 buildComposerDraft（Composer 参数 schema 的
 * 单点组装处）。modality 缺失返回 null——草稿无模态不可提交；其余缺口由
 * configRunBlockReason 把关。
 */
export function buildConfigNodeDraft(
  node: WorkflowNode,
  params: ConfigNodeParams,
  projectId?: string,
): Omit<ComposerDraft, "clientRequestId"> | null {
  if (!params.modality) return null;
  return buildComposerDraft({
    node,
    projectId,
    modality: params.modality,
    prompt: params.prompt,
    references: params.references,
    modelId: params.modelId,
    genType: params.generationType ?? "text-to-video",
    imageSettings: { ...DEFAULT_IMAGE_SETTINGS, ...params.image },
    videoSettings: { ...DEFAULT_VIDEO_SETTINGS, ...params.video },
    advanced: { autoValidateAssets: true, autoLinkReferences: true },
    markOn: false,
    marks: [],
    pickableNodes: [],
    modelIgnoresSize: false,
    draftMode: params.draft,
    draftModelId: params.draftModelId,
  });
}

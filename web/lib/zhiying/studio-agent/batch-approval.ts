/**
 * Y7-PR3 批量审批卡的纯数据层：把 request_generation 的 wait 参数折叠成逐项编辑态，
 * 构造 quote/decision 请求体，并把服务端的硬错误消息（"item 0: ...; item 1: ..."）
 * 拆回逐项。所有校验权威都在服务端（设计 §3.8 第 2 层），这里不做第四套校验。
 */

import type { BatchApprovalItemEdit, GenerationBatchItemStatus, ModelCatalogItem } from "./types";

export const BATCH_MIN_COUNT = 1;
export const BATCH_MAX_COUNT = 4; // GenerationBatchRequest.MAX_ITEM_COUNT
export const QUOTE_DEBOUNCE_MS = 300;

/** wait.arguments.items[i]（GenerationBatchRequest.Item 的 JSON 面）。 */
export type BatchWaitItem = {
  index: number;
  modality: "image" | "video";
  modelId: string;
  prompt: string;
  spec: Record<string, unknown>;
  referenceAssetIds: string[];
  episodeIndex?: number;
};

/**
 * 旧扁平 payload（modality/modelId/prompt/aspectRatio...）不是批：返回 null，卡片保持原样。
 * 只有显式 items[] 才走 batch 形态（设计 §3.1：单条 = items.length 1）。
 */
export function batchWaitItems(argumentsPayload?: Record<string, unknown> | null): BatchWaitItem[] | null {
  const raw = argumentsPayload?.items;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const items: BatchWaitItem[] = [];
  raw.forEach((value, index) => {
    if (!value || typeof value !== "object") return;
    const item = value as Record<string, unknown>;
    const spec = item.spec && typeof item.spec === "object" && !Array.isArray(item.spec)
      ? { ...(item.spec as Record<string, unknown>) }
      : {};
    if (spec.count == null) spec.count = BATCH_MIN_COUNT;
    const modality = item.modality === "image" ? "image" : "video";
    items.push({
      index,
      modality,
      modelId: typeof item.modelId === "string" ? item.modelId : "",
      prompt: typeof item.prompt === "string" ? item.prompt : "",
      spec,
      referenceAssetIds: Array.isArray(item.referenceAssetIds)
        ? item.referenceAssetIds.filter((id): id is string => typeof id === "string")
        : [],
      ...(typeof item.episodeIndex === "number" ? { episodeIndex: item.episodeIndex } : {}),
    });
  });
  return items.length ? items : null;
}

/** 默认全选；模型/规格取 wait 原值，不预填用户没批准过的参数。 */
export function initialBatchEdits(items: BatchWaitItem[]): BatchApprovalItemEdit[] {
  return items.map((item) => ({ index: item.index, selected: true, modelId: item.modelId, spec: { ...item.spec } }));
}

/** 请求体只带 index/selected/modelId/spec；prompt 与 references 不上行。 */
export function batchItemsBody(edits: BatchApprovalItemEdit[]): BatchApprovalItemEdit[] {
  return edits.map(({ index, selected, modelId, spec }) => ({ index, selected, modelId, spec: { ...spec } }));
}

export function selectedCount(edits: BatchApprovalItemEdit[]): number {
  return edits.filter((edit) => edit.selected).length;
}

/** 硬错误消息按 "item N: ..." 拆回逐项；不带前缀的保留为整批错误。 */
export function quoteErrorsByIndex(message: string | null | undefined): { byIndex: Record<number, string>; rest: string | null } {
  const byIndex: Record<number, string> = {};
  if (!message) return { byIndex, rest: null };
  const rest: string[] = [];
  for (const chunk of message.split("; ")) {
    const match = /^item\s+(\d+):\s*(.+)$/u.exec(chunk.trim());
    if (match) byIndex[Number(match[1])] = match[2];
    else if (chunk.trim()) rest.push(chunk.trim());
  }
  return { byIndex, rest: rest.length ? rest.join("；") : null };
}

export function quoteExpired(expiresAt: string | null | undefined, now = Date.now()): boolean {
  if (!expiresAt) return false;
  const at = new Date(expiresAt).getTime();
  return Number.isFinite(at) && at <= now;
}

// —— 规格字段：只呈现 wait 里已有的字段 + count；是否受支持由模型能力声明，不猜默认值 ——

const SPEC_ALIASES: Record<string, string> = {
  ratio: "aspectRatio",
  duration: "durationSeconds",
  targetSeconds: "durationSeconds",
  audio: "generateAudio",
};
const SPEC_LABELS: Record<string, string> = {
  aspectRatio: "比例",
  durationSeconds: "时长",
  resolution: "分辨率",
  quality: "画质",
  count: "数量",
  generateAudio: "音频",
  size: "尺寸",
};
const SPEC_ORDER = ["aspectRatio", "durationSeconds", "resolution", "quality", "count", "generateAudio", "size"];

export type BatchSpecField = {
  key: string;
  label: string;
  value: string | number;
  kind: "enum" | "integer" | "text";
  options?: string[];
  min?: number;
  max?: number;
  /** 当前模型能力是否声明了该字段；false 时只读标红，不静默重置。 */
  supported: boolean;
};

function parameterSchema(model: ModelCatalogItem | undefined, modality: BatchWaitItem["modality"]): Record<string, unknown> | null {
  const schema = model?.composerCapabilities?.parameterSchema;
  if (!schema || typeof schema !== "object") return null;
  const perModality = (schema as Record<string, unknown>)[modality];
  if (perModality && typeof perModality === "object" && !Array.isArray(perModality)) return perModality as Record<string, unknown>;
  return schema;
}

function normalizeSchema(schema: Record<string, unknown> | null): Record<string, Record<string, unknown>> {
  const normalized: Record<string, Record<string, unknown>> = {};
  for (const [key, rule] of Object.entries(schema ?? {})) {
    if (!rule || typeof rule !== "object" || Array.isArray(rule)) continue;
    normalized[SPEC_ALIASES[key] ?? key] = rule as Record<string, unknown>;
  }
  return normalized;
}

function integerOf(value: unknown): number | undefined {
  const number = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(number) ? number : undefined;
}

export function batchSpecFields(spec: Record<string, unknown>, model?: ModelCatalogItem, modality: BatchWaitItem["modality"] = "video"): BatchSpecField[] {
  const declared = normalizeSchema(parameterSchema(model, modality));
  const keys = [...new Set([...Object.keys(spec), "count"])]
    .sort((left, right) => {
      const a = SPEC_ORDER.indexOf(left);
      const b = SPEC_ORDER.indexOf(right);
      return (a < 0 ? SPEC_ORDER.length : a) - (b < 0 ? SPEC_ORDER.length : b);
    });
  return keys.map((key) => {
    const value = spec[key];
    const rule = declared[key];
    const label = SPEC_LABELS[key] ?? key;
    if (key === "count") {
      return { key, label, value: Number(value ?? BATCH_MIN_COUNT), kind: "integer" as const, min: BATCH_MIN_COUNT, max: BATCH_MAX_COUNT, supported: true };
    }
    if (!rule) {
      return { key, label, value: value == null ? "" : typeof value === "number" ? value : String(value), kind: "text" as const, supported: false };
    }
    if (Array.isArray(rule.enum)) {
      return { key, label, value: String(value ?? ""), kind: "enum" as const, options: rule.enum.map(String), supported: true };
    }
    if (rule.type === "integer" || rule.min != null || rule.max != null) {
      return {
        key, label, value: Number(value ?? rule.min ?? 0), kind: "integer" as const,
        min: integerOf(rule.min) ?? BATCH_MIN_COUNT, max: integerOf(rule.max), supported: true,
      };
    }
    return { key, label, value: value == null ? "" : String(value), kind: "text" as const, supported: true };
  });
}

/** 关键规格一句话摘要（看板行/折叠摘要用）；空规格返回空串。 */
export function specSummary(spec: Record<string, unknown> | null | undefined): string {
  if (!spec) return "";
  return SPEC_ORDER
    .filter((key) => spec[key] != null && spec[key] !== "")
    .map((key) => `${SPEC_LABELS[key] ?? key} ${spec[key]}`)
    .join(" · ");
}

export function shortId(id?: string | null, size = 8): string {
  if (!id) return "";
  return id.length <= size + 2 ? id : `…${id.slice(-size)}`;
}

const ITEM_STATUS_LABELS: Record<GenerationBatchItemStatus, string> = {
  pending: "待提交", queued: "排队中", submitted: "已提交", running: "生成中",
  succeeded: "成功", failed: "失败", cancelled: "已取消", not_selected: "未选中",
};

export function batchItemStatusLabel(status: GenerationBatchItemStatus): string {
  return ITEM_STATUS_LABELS[status] ?? status;
}

const BATCH_STATUS_LABELS: Record<string, string> = {
  queued: "排队中", running: "制作中", succeeded: "全部完成",
  partial: "部分完成", failed: "全部失败", cancelled: "已取消",
};

export function batchStatusLabel(status: string): string {
  return BATCH_STATUS_LABELS[status] ?? status;
}

export function isBatchOpen(status: string): boolean {
  return status === "queued" || status === "running";
}

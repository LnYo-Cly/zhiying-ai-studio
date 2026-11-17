import type { CreativeCatalogItem } from "./creative-catalog-api";

export type WorkbenchMediaType = "image" | "video" | "audio";

export type WorkbenchInputSlot = {
  key: string;
  name: string;
  mediaTypes: WorkbenchMediaType[];
  minCount: number;
  maxCount: number;
  required: boolean;
};

export type WorkbenchInputContract = {
  promptRequired: boolean;
  slots: WorkbenchInputSlot[];
};

export type WorkbenchToolSettings = {
  ratio?: string;
  resolution?: "1k" | "2k" | "4k";
  count?: 1 | 2 | 3 | 4;
};

export type WorkbenchToolPayload = {
  promptTemplate: string;
  inputContract: WorkbenchInputContract;
  resultExample?: { description?: string };
  defaultSettings?: WorkbenchToolSettings;
};

export type WorkbenchMediaCounts = Record<WorkbenchMediaType, number>;

/** 目录项 → 工具契约；非 workbench_tool 或形状缺失时返回 null（不阻断旧三种 kind）。 */
export function readWorkbenchToolPayload(item: CreativeCatalogItem | null | undefined): WorkbenchToolPayload | null {
  if (!item || item.kind !== "workbench_tool") return null;
  const payload = item.promptPayload as unknown as (WorkbenchToolPayload & { defaultSettings?: unknown }) | undefined;
  if (!payload || typeof payload.promptTemplate !== "string") return null;
  if (!payload.inputContract || !Array.isArray(payload.inputContract.slots)) return null;
  const { defaultSettings: rawSettings, ...rest } = payload;
  const defaultSettings = readDefaultSettings(rawSettings);
  return defaultSettings ? { ...rest, defaultSettings } : rest;
}

function readDefaultSettings(value: unknown): WorkbenchToolSettings | undefined {
  if (!value || typeof value !== "object") return undefined;
  const row = value as Record<string, unknown>;
  const settings: WorkbenchToolSettings = {};
  if (typeof row.ratio === "string" && row.ratio.trim()) settings.ratio = row.ratio;
  if (row.resolution === "1k" || row.resolution === "2k" || row.resolution === "4k") settings.resolution = row.resolution;
  if (row.count === 1 || row.count === 2 || row.count === 3 || row.count === 4) settings.count = row.count;
  return Object.keys(settings).length ? settings : undefined;
}

/** 当前 Composer 参考素材按源节点类型计数（槽位只声明媒体类型，不做逐槽绑定）。 */
export function countWorkbenchMedia(references: Array<{ sourceNodeKind: string }>): WorkbenchMediaCounts {
  const counts: WorkbenchMediaCounts = { image: 0, video: 0, audio: 0 };
  for (const reference of references) {
    if (reference.sourceNodeKind === "image" || reference.sourceNodeKind === "video" || reference.sourceNodeKind === "audio") {
      counts[reference.sourceNodeKind] += 1;
    }
  }
  return counts;
}

/**
 * 缺件判定的唯一实现（UI 只消费返回值）：
 * 按槽位声明顺序返回第一个原因；槽位都满足后再看 promptRequired。
 * 语义对齐影策只读实现：count < minCount，或 required 且 count === 0 视为缺件；count > maxCount 视为超限。
 */
export function describeWorkbenchInputGap(
  payload: Pick<WorkbenchToolPayload, "inputContract"> | null | undefined,
  prompt: string,
  counts: WorkbenchMediaCounts,
): string | null {
  if (!payload) return null;
  const { inputContract } = payload;
  for (const slot of inputContract.slots) {
    const count = slot.mediaTypes.reduce((sum, mediaType) => sum + (counts[mediaType] ?? 0), 0);
    const unit = mediaUnit(slot.mediaTypes);
    if (count > slot.maxCount) return `最多 ${slot.maxCount} ${unit}：${slot.name}（当前 ${count}）`;
    if (count < slot.minCount || (slot.required && count === 0)) {
      const need = Math.max(slot.minCount, slot.required ? 1 : 0) - count;
      return `还需要 ${need} ${unit}：${slot.name}`;
    }
  }
  if (inputContract.promptRequired && !prompt.trim()) return "请先填写提示词";
  return null;
}

function mediaUnit(mediaTypes: WorkbenchMediaType[]): string {
  if (mediaTypes.length !== 1) return "个素材";
  if (mediaTypes[0] === "image") return "张图片";
  if (mediaTypes[0] === "video") return "段视频";
  return "段音频";
}

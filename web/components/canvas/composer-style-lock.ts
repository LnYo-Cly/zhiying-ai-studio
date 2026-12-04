import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { CreativeCatalogItem } from "@/lib/zhiying/creative-catalog-api";

export interface StyleLockSummary {
  id: string;
  label: string;
  previewUrl?: string;
  constraintText: string;
}

/**
 * CMP-02 风格锁模：风格条目可约束可用模型；选中带约束的风格时，
 * 若当前模型不在约束内，切到目录里第一个可用的约束模型。
 */
export function pickLockedModel(
  item: CreativeCatalogItem | null,
  currentModel: string,
  models: ModelCatalogItem[],
): string | null {
  const constraints = item?.modelConstraints?.filter(Boolean) ?? [];
  if (!constraints.length) return null;
  if (constraints.includes(currentModel)) return null;
  return constraints.find((id) => models.some((model) => model.id === id)) ?? null;
}

/**
 * 1 行视觉风格锁定摘要：从已选风格预设提取精简视觉约束，供视觉锚点条展示与提示词注入。
 */
export function buildStyleLockSummary(item: CreativeCatalogItem | null | undefined): StyleLockSummary | null {
  if (!item) return null;
  const label = item.name?.trim();
  if (!label) return null;
  const rawFragment = item.promptPayload?.promptFragment ?? item.promptPayload?.prompt;
  const fragment = typeof rawFragment === "string" ? rawFragment.replace(/\s+/g, " ").trim() : "";
  const detail = fragment || item.tags?.filter(Boolean).slice(0, 3).join(" / ") || "";
  const constraintText = detail
    ? (detail.includes(label) ? detail : `画风锁定「${label}」：${detail}`)
    : `画风锁定「${label}」`;
  return {
    id: `style:${item.id}`,
    label,
    previewUrl: item.previewUri || undefined,
    constraintText,
  };
}

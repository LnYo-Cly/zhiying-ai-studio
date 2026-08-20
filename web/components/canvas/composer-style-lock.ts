import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { CreativeCatalogItem } from "@/lib/zhiying/creative-catalog-api";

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

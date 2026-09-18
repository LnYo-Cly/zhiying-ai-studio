"use client";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { cn } from "@/lib/utils";

// 模型档位成本徽标（Neowow §3.2 成本透明 + LibTV §5.3 版本徽标）。
// 样式按 DESIGN.md chips：胶囊、ink/[0.06] 底、muted 字（ink token 双主题对位），不引入新色相。
// 只展示目录原样数据，前端不做价格换算；无对应字段时返回 null，不渲染空壳。
const badgeClass =
  "inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-ink/[0.06] px-2 py-0.5 text-xs leading-4 tabular-nums text-ink-muted";

/** 成本徽标文案：creditCost 是目录的「每次调用积分」，原样展示。 */
export function modelCostLabel(model: ModelCatalogItem): string | null {
  return typeof model.creditCost === "number" ? `≈${model.creditCost} 积分/次` : null;
}

const VERSION_TOKEN = /\d+(?:\.\d+)*/g;

/**
 * 版本徽标文案：目录暂无独立 version 字段（字段缺口见 task report），
 * 从 displayName 取首个独立数字串（"Seedance 2.0 Mini"→"2.0"）；
 * 数字紧跟字母的 token（如 "27B" 参数量）不是版本，跳过。
 */
export function modelVersionLabel(model: ModelCatalogItem): string | null {
  const name = model.displayName;
  for (const match of name.matchAll(VERSION_TOKEN)) {
    const next = name.charAt((match.index ?? 0) + match[0].length);
    if (next && /[A-Za-z0-9]/.test(next)) continue;
    return match[0];
  }
  return null;
}

function BadgePill({ label, title, className }: { label: string; title: string; className?: string }) {
  return <span className={cn(badgeClass, className)} title={title}>{label}</span>;
}

/** 版本徽标（LibTV §5.3 模型版本类）：displayName 含版本号才渲染。 */
export function ModelVersionBadge({ model, className }: { model: ModelCatalogItem; className?: string }) {
  const label = modelVersionLabel(model);
  return label ? <BadgePill label={label} title={`模型版本 ${label}`} className={className} /> : null;
}

/** 成本徽标（Neowow §3.2）：目录有 creditCost 才渲染。 */
export function ModelCostBadge({ model, className }: { model: ModelCatalogItem; className?: string }) {
  const label = modelCostLabel(model);
  return label ? <BadgePill label={label} title={`每次生成约消耗 ${model.creditCost} 积分`} className={className} /> : null;
}

/** Composer 参数行单徽标：有价显成本，无价降级版本徽标，皆无则隐藏。 */
export function ModelCostOrVersionBadge({ model, className }: { model?: ModelCatalogItem; className?: string }) {
  if (!model) return null;
  return modelCostLabel(model)
    ? <ModelCostBadge model={model} className={className} />
    : <ModelVersionBadge model={model} className={className} />;
}

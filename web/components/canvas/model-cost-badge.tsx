"use client";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { modelCatalogScope } from "@/lib/zhiying/studio-agent/model-catalog";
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

/**
 * 每百万 Token 定价徽标文案：目录 pricingPerMillionTokens 原样展示，不做换算。
 * unit=credit → 「积分」；其他币种原样带出；unit 缺失时只显数值，不猜币种。
 */
export function modelPricingLabel(model: ModelCatalogItem): string | null {
  const pricing = model.pricingPerMillionTokens;
  if (!pricing) return null;
  const parts: string[] = [];
  if (typeof pricing.input === "number") parts.push(`输入 ${pricing.input}`);
  if (typeof pricing.output === "number") parts.push(`输出 ${pricing.output}`);
  if (!parts.length) return null;
  const unit = pricing.unit === "credit" ? "积分" : (pricing.unit ?? "");
  return `${parts.join(" · ")}${unit ? ` ${unit}` : ""}/百万 Token`;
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

/** BYOK 徽标：模型走你在「设置 → 平台密钥」配置的凭据，不消耗平台积分。 */
export function ModelByokBadge({ className }: { className?: string }) {
  return <BadgePill label="你的密钥" title="该模型将使用你在设置中配置的平台密钥，不消耗积分" className={className} />;
}

/** BYOK 未就绪徽标：凭据缺失/停用时不能显示「你的密钥」——那是可消费承诺，显真相。 */
export function ModelCredentialMissingBadge({ className }: { className?: string }) {
  return <BadgePill label="需配置密钥" title="该模型需要你在「设置 → 平台密钥」配置并启用凭据后才能使用" className={className} />;
}

/** 每百万 Token 定价徽标：BYOK 条目不消费平台积分价，目录无价时返回 null 不显假 pill。 */
export function ModelPricingBadge({ model, className }: { model: ModelCatalogItem; className?: string }) {
  if (modelCatalogScope(model) === "user") return null;
  const label = modelPricingLabel(model);
  return label ? <BadgePill label={label} title="每百万 Token 定价（输入/输出）" className={className} /> : null;
}

/** 运营标签 chips：目录 opsTags 原样渲染（label + 可选 value），无标签返回 null。 */
export function ModelOpsTagBadges({ model, className }: { model: ModelCatalogItem; className?: string }) {
  if (!model.opsTags?.length) return null;
  return (
    <>
      {model.opsTags.map((tag, index) => (
        <BadgePill
          key={`${tag.kind ?? "tag"}-${index}`}
          label={tag.value ? `${tag.label} ${tag.value}` : tag.label}
          title={tag.kind ?? "运营标签"}
          className={className}
        />
      ))}
    </>
  );
}

/** 成本徽标（Neowow §3.2）：目录有 creditCost 才渲染；用户域模型展示密钥徽标。 */
export function ModelCostBadge({ model, className }: { model: ModelCatalogItem; className?: string }) {
  if (modelCatalogScope(model) === "user") {
    return model.credentialReady === false
      ? <ModelCredentialMissingBadge className={className} />
      : <ModelByokBadge className={className} />;
  }
  const label = modelCostLabel(model);
  return label ? <BadgePill label={label} title={`每次生成约消耗 ${model.creditCost} 积分`} className={className} /> : null;
}

/** Composer 参数行单徽标：用户域显密钥徽标，有价显成本，无价降级版本徽标，皆无则隐藏。 */
export function ModelCostOrVersionBadge({ model, className }: { model?: ModelCatalogItem; className?: string }) {
  if (!model) return null;
  if (modelCatalogScope(model) === "user") {
    return model.credentialReady === false
      ? <ModelCredentialMissingBadge className={className} />
      : <ModelByokBadge className={className} />;
  }
  return modelCostLabel(model)
    ? <ModelCostBadge model={model} className={className} />
    : <ModelVersionBadge model={model} className={className} />;
}

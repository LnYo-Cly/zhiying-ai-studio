"use client";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { modelCatalogScope } from "@/lib/zhiying/studio-agent/model-catalog";
import { cn } from "@/lib/utils";

// 模型档位成本徽标（Neowow §3.2 成本透明 + LibTV §5.3 版本徽标）。
// 样式按 DESIGN.md chips：胶囊；默认 muted（ink/[0.06] 底 + ink-muted 字），
// 语义色只取既有 accent-*-tint 底与 accent-* 字，不引入新色相。
// 只展示目录原样数据，前端不做价格换算；无对应字段时返回 null，不渲染空壳。

type BadgeTone = "muted" | "info" | "success" | "warning";

const badgeBase =
  "inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs leading-4 tabular-nums";

const BADGE_TONES: Record<BadgeTone, string> = {
  muted: "bg-ink/[0.06] text-ink-muted",
  info: "bg-accent-info-tint text-accent-info",
  success: "bg-accent-success-tint text-accent-success",
  warning: "bg-accent-warning-tint text-accent-warning",
};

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

function BadgePill({
  label,
  title,
  tone = "muted",
  className,
}: {
  label: string;
  title: string;
  tone?: BadgeTone;
  className?: string;
}) {
  return <span className={cn(badgeBase, BADGE_TONES[tone], className)} title={title}>{label}</span>;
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
  return <BadgePill label="需配置密钥" title="该模型需要你在「设置 → 平台密钥」配置并启用凭据后才能使用" tone="warning" className={className} />;
}

/** 每百万 Token 定价徽标：BYOK 条目不消费平台积分价，目录无价时返回 null 不显假 pill。 */
export function ModelPricingBadge({ model, className }: { model: ModelCatalogItem; className?: string }) {
  if (modelCatalogScope(model) === "user") return null;
  const label = modelPricingLabel(model);
  return label ? <BadgePill label={label} title="每百万 Token 定价（输入/输出）" className={className} /> : null;
}

/** 运营标签 kind → 语义色：官方=info、特价=success、倍率=warning；未知 kind 用 muted，不猜色。 */
function opsTagTone(kind?: string | null): BadgeTone {
  switch (kind) {
    case "official":
      return "info";
    case "special-price":
      return "success";
    case "multiplier":
      return "warning";
    default:
      return "muted";
  }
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
          tone={opsTagTone(tag.kind)}
          className={className}
        />
      ))}
    </>
  );
}

/** 能力 chips：只渲染真实字段（supportsVision→视觉、supportsTools→工具、contextWindowTokens→上下文），info 色；能力行不再拼字符串。 */
export function ModelCapabilityBadges({ model, className }: { model: ModelCatalogItem; className?: string }) {
  const caps: Array<{ label: string; hint: string }> = [];
  if (model.supportsVision) caps.push({ label: "视觉", hint: "支持图像/视觉理解输入" });
  if (model.supportsTools) caps.push({ label: "工具", hint: "支持工具调用" });
  if (typeof model.contextWindowTokens === "number" && model.contextWindowTokens > 0) {
    caps.push({ label: `上下文 ${Intl.NumberFormat("en", { notation: "compact" }).format(model.contextWindowTokens)}`, hint: `上下文窗口 ${model.contextWindowTokens} tokens` });
  }
  if (!caps.length) return null;
  return (
    <>
      {caps.map((cap) => (
        <BadgePill key={cap.label} label={cap.label} title={cap.hint} tone="info" className={className} />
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

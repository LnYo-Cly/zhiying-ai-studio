"use client";

// Agent 模型选择浮层（对齐影策参考截图）：锚定输入栏模型钮的双栏 Popover。
// 组件优先：ui/Popover 负责锚定/碰撞/Escape/焦点归还，ui/Command(cmdk) 负责键盘与
// role=option/aria-selected 语义，ai-elements ModelSelector 内层 List/Group/Item/Empty/
// Name/Logo 复用官方封装；不再手搓 role=option + 方向键监听。
// 只展示目录真实字段：displayName、能力位、上下文窗口、creditCost/BYOK 徽标，
// 以及后端下发的 providerBrandId 徽标、channelCount/providerDisplayName 渠道信息、
// opsTags 运营标签与 pricingPerMillionTokens 定价 pill——字段缺席即不渲染，前端不推断。
// BYOK credentialReady=false 条目可见不可选，行内引导去设置页配置密钥。

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { modelCatalogScope, modelChannelLabel, modelCredentialReady, type ModelCatalogScope } from "@/lib/zhiying/studio-agent/model-catalog";
import { ModelCostBadge, ModelOpsTagBadges, ModelPricingBadge, ModelVersionBadge, modelVersionLabel } from "@/components/canvas/model-cost-badge";
import { ComposerSelectorButton } from "@/components/canvas/composer-shell";
import { Button } from "@/components/ui/button";
import { Command } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  ModelSelectorEmpty,
  ModelSelectorGroup,
  ModelSelectorItem,
  ModelSelectorList,
  ModelSelectorLogo,
  ModelSelectorName,
} from "@/components/ai-elements/model-selector";
import { cn } from "@/lib/utils";

type ProviderGroup = { key: string; providerId: string; scope: ModelCatalogScope; models: ModelCatalogItem[] };

/** models.dev 有官方 logo 的真实 provider（当前目录仅 openai 命中）；其余用首字母块，不伪造品牌。 */
const LOGO_PROVIDERS = new Set(["openai"]);

export type AgentModelPickerProps = {
  models: ModelCatalogItem[];
  currentModel?: string;
  onSelect: (modelId: string) => void;
  disabled?: boolean;
};

function scopeLabel(scope: ModelCatalogScope): string {
  return scope === "user" ? "我的模型" : "官方渠道";
}

/** 品牌不可推断时的人字形标块：providerId 首字符，不假装有官方 logo。 */
function ProviderTile({ providerId, className }: { providerId: string; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-surface-hover text-[12px] font-bold uppercase text-ink-soft", className)}>
      {providerId.charAt(0) || "?"}
    </span>
  );
}

function ProviderIcon({ providerId, brandId, className }: { providerId: string; brandId?: string | null; className?: string }) {
  // providerBrandId 是后端下发的 models.dev 标识（catalog metadata.providerBrandId），可信才用；
  // 缺省再看 providerId 是否命中已知 logo 集，否则首字母块，不伪造品牌。
  const logoId = brandId ?? (LOGO_PROVIDERS.has(providerId) ? providerId : null);
  if (logoId) {
    return <ModelSelectorLogo provider={logoId} className={cn("size-4", className)} />;
  }
  return <ProviderTile providerId={providerId} className={className} />;
}

function groupByProvider(models: ModelCatalogItem[]): ProviderGroup[] {
  const groups = new Map<string, ProviderGroup>();
  for (const model of models) {
    const scope = modelCatalogScope(model);
    const key = `${scope}:${model.providerId}`;
    const group = groups.get(key);
    if (group) group.models.push(model);
    else groups.set(key, { key, providerId: model.providerId, scope, models: [model] });
  }
  return [...groups.values()];
}

function capabilityLine(model: ModelCatalogItem): string {
  const parts: string[] = [];
  if (model.supportsVision) parts.push("视觉");
  if (model.supportsTools) parts.push("工具");
  if (typeof model.contextWindowTokens === "number" && model.contextWindowTokens > 0) {
    parts.push(`上下文 ${Intl.NumberFormat("en", { notation: "compact" }).format(model.contextWindowTokens)}`);
  }
  return parts.join(" · ");
}

/** ≤720px 改用「品牌 → 模型」单列 drill-in，而不是压扁双栏。 */
function useNarrowPane(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(max-width: 720px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);
  return narrow;
}

export function AgentModelPicker({ models, currentModel, onSelect, disabled }: AgentModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [compactView, setCompactView] = useState<"rail" | "models">("rail");
  const commandRef = useRef<HTMLDivElement>(null);
  const narrow = useNarrowPane();
  const groups = useMemo(() => groupByProvider(models), [models]);
  const current = models.find((model) => model.id === currentModel);
  const activeGroup = groups.find((group) => group.key === activeKey) ?? groups[0] ?? null;
  const activeModels = activeGroup?.models ?? [];

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) return;
    setActiveKey(groups.find((group) => group.models.some((model) => model.id === currentModel))?.key ?? groups[0]?.key ?? null);
    setCompactView("rail");
  }

  const trigger = (
    <ComposerSelectorButton
      className="min-w-0 max-w-44 shrink px-1.5"
      aria-label="选择模型"
      title={current ? `${current.providerId} · ${current.displayName}` : "选择模型"}
      disabled={disabled}
      data-model-picker-trigger
    >
      <ProviderIcon providerId={current?.providerId ?? "?"} brandId={current?.providerBrandId} className="size-4" />
      <span className="truncate">{current ? `${current.providerId} · ${current.displayName}` : "选择模型"}</span>
      <ChevronDown className="size-3.5 shrink-0" />
    </ComposerSelectorButton>
  );

  const showRail = !narrow || compactView === "rail";
  const showList = !narrow || compactView === "models";

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger render={trigger} />
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        initialFocus={commandRef}
        className="w-[min(50rem,calc(100vw-1rem))] gap-0 overflow-hidden rounded-2xl p-2"
        data-model-picker
      >
        <Command ref={commandRef} shouldFilter={false} aria-label="选择模型" className="gap-0 rounded-xl p-0 outline-none">
          <div className="flex min-h-0 gap-3.5">
            {showRail ? (
              <div className={cn("flex shrink-0 flex-col gap-0.5 overflow-y-auto", narrow ? "w-full" : "w-[250px]")} data-model-rail>
                {groups.map((group) => (
                  <Button
                    key={group.key}
                    type="button"
                    variant="ghost"
                    aria-pressed={group.key === activeGroup?.key}
                    data-provider={group.providerId}
                    className={cn(
                      "h-auto w-full justify-start gap-2.5 whitespace-normal rounded-[13px] px-2.5 py-2 text-left",
                      group.key === activeGroup?.key ? "bg-surface-card ring-1 ring-line-strong hover:bg-surface-card" : "text-ink-muted",
                    )}
                    onClick={() => { setActiveKey(group.key); setCompactView("models"); }}
                  >
                    <ProviderIcon providerId={group.providerId} brandId={group.models[0]?.providerBrandId} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-ink">{group.providerId}</span>
                      <span className="block text-[11px] text-ink-muted">{group.models.length} 个模型 · {scopeLabel(group.scope)}</span>
                    </span>
                    <ChevronRight className="size-3 shrink-0 text-ink-floor" />
                  </Button>
                ))}
                {groups.some((group) => group.scope === "user") ? (
                  <Link href="/settings" className="mx-2 mt-1 rounded-md px-1 py-1 text-[11px] text-ink-muted underline-offset-2 transition hover:text-ink hover:underline">
                    管理平台密钥 →
                  </Link>
                ) : null}
                {!groups.length ? <p className="px-3 py-4 text-center text-xs text-ink-muted">暂无可用模型</p> : null}
              </div>
            ) : null}
            {showList ? (
              <div className="flex min-w-0 flex-1 flex-col">
                {narrow ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-model-back
                    className="mb-1 justify-start gap-1 px-2 text-[13px] text-ink-muted"
                    onClick={() => setCompactView("rail")}
                  >
                    <ChevronLeft className="size-4" />
                    <span className="truncate">{activeGroup ? `${activeGroup.providerId} · ${activeGroup.models.length} 个模型` : "返回"}</span>
                  </Button>
                ) : null}
                <ModelSelectorList className="max-h-[min(26rem,calc(100dvh-8rem))] flex-1 p-0 pr-0.5" aria-label="模型列表">
                  <ModelSelectorGroup className="p-0">
                    {activeModels.map((model) => (
                      <ModelRow
                        key={model.id}
                        model={model}
                        current={model.id === currentModel}
                        onSelect={(modelId) => { onSelect(modelId); setOpen(false); }}
                      />
                    ))}
                  </ModelSelectorGroup>
                  <ModelSelectorEmpty className="py-10 text-[13px] text-ink-muted">该分组暂无模型</ModelSelectorEmpty>
                </ModelSelectorList>
              </div>
            ) : null}
          </div>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function ModelRow({ model, current, onSelect }: { model: ModelCatalogItem; current: boolean; onSelect: (modelId: string) => void }) {
  const ready = modelCredentialReady(model);
  const line = capabilityLine(model);
  const channel = modelChannelLabel(model);
  const badges = modelVersionLabel(model) != null || (model.opsTags?.length ?? 0) > 0;
  return (
    <ModelSelectorItem
      value={model.id}
      data-model-item={model.id}
      data-checked={current ? "true" : undefined}
      disabled={!ready}
      onSelect={() => { if (ready) onSelect(model.id); }}
      className={cn(
        "items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] data-selected:bg-surface-hover data-selected:text-ink",
        !ready && "opacity-60 data-[disabled=true]:pointer-events-auto",
      )}
    >
      <ProviderIcon providerId={model.providerId} brandId={model.providerBrandId} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center justify-between gap-2">
          <ModelSelectorName className="text-[13px] font-semibold text-ink">{model.displayName}</ModelSelectorName>
          <span className="flex shrink-0 items-center gap-1">
            <ModelPricingBadge model={model} />
            <ModelCostBadge model={model} />
          </span>
        </span>
        {line ? <span className="text-[11px] leading-4 text-ink-muted">{line}</span> : null}
        {channel ? <span className="text-[11px] leading-4 text-ink-muted">{channel}</span> : null}
        {badges ? (
          <span className="flex flex-wrap items-center gap-1">
            <ModelVersionBadge model={model} />
            <ModelOpsTagBadges model={model} />
          </span>
        ) : null}
        {!ready ? (
          <span className="text-[11px] leading-4 text-ink-muted">
            凭据未就绪 ·{" "}
            <Link href="/settings" className="text-ink underline underline-offset-2 transition hover:opacity-80">去设置页配置密钥</Link>
          </span>
        ) : null}
      </span>
    </ModelSelectorItem>
  );
}

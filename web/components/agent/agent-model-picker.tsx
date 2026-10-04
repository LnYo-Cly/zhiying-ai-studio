"use client";

// Agent 模型选择浮层（对齐影策截图）：锚定输入栏模型钮的双栏 Popover——
// 左栏按真实 providerId 分组（官方渠道 / 我的模型），右栏该 provider 下的模型条目。
// 只展示目录真实字段：displayName、能力位、上下文窗口、creditCost/BYOK 徽标；
// 不推断品牌名、渠道名或每百万 Token 价（目录字段无此口径）。
// BYOK credentialReady=false 条目可见不可选，行内引导去设置页配置密钥。

import { useMemo, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { modelCatalogScope, modelCredentialReady } from "@/lib/zhiying/studio-agent/model-catalog";
import { ModelCostBadge, ModelVersionBadge } from "@/components/canvas/model-cost-badge";
import { ComposerSelectorButton } from "@/components/canvas/composer-shell";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type ProviderGroup = { key: string; providerId: string; models: ModelCatalogItem[] };
type ProviderSection = { label: string; groups: ProviderGroup[] };

export type AgentModelPickerProps = {
  models: ModelCatalogItem[];
  currentModel?: string;
  onSelect: (modelId: string) => void;
  disabled?: boolean;
};

/** 品牌不可推断时的人字形标块：providerId 首字符，不假装有官方 logo。 */
function ProviderTile({ providerId, className }: { providerId: string; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("grid size-5 shrink-0 place-items-center rounded-md bg-surface-hover text-[10px] font-bold uppercase text-ink-soft", className)}>
      {providerId.charAt(0) || "?"}
    </span>
  );
}

function groupByScope(models: ModelCatalogItem[]): ProviderSection[] {
  const scopes: Array<{ scope: "official" | "user"; label: string }> = [
    { scope: "official", label: "官方渠道" },
    { scope: "user", label: "我的模型" },
  ];
  const sections: ProviderSection[] = [];
  for (const { scope, label } of scopes) {
    const byProvider = new Map<string, ModelCatalogItem[]>();
    for (const model of models) {
      if (modelCatalogScope(model) !== scope) continue;
      const list = byProvider.get(model.providerId) ?? [];
      list.push(model);
      byProvider.set(model.providerId, list);
    }
    const groups = [...byProvider.entries()].map(([providerId, items]) => ({ key: `${scope}:${providerId}`, providerId, models: items }));
    if (groups.length) sections.push({ label, groups });
  }
  return sections;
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

/** 栏内 ↑↓/Home/End 在 option 按钮间移焦；Esc 关弹层由 Base UI Popover 自带。 */
function handleOptionKeys(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") return;
  const options = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled="true"])')];
  const index = options.indexOf(document.activeElement as HTMLElement);
  if (index < 0) return;
  event.preventDefault();
  const next = event.key === "ArrowDown" ? Math.min(options.length - 1, index + 1)
    : event.key === "ArrowUp" ? Math.max(0, index - 1)
      : event.key === "Home" ? 0 : options.length - 1;
  options[next]?.focus();
}

export function AgentModelPicker({ models, currentModel, onSelect, disabled }: AgentModelPickerProps) {
  const [open, setOpen] = useState(false);
  const sections = useMemo(() => groupByScope(models), [models]);
  const current = models.find((model) => model.id === currentModel);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const groups = sections.flatMap((section) => section.groups);
  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) setActiveGroup(groups.find((group) => group.models.some((model) => model.id === currentModel))?.key ?? groups[0]?.key ?? null);
  }

  const activeModels = groups.find((group) => group.key === activeGroup)?.models ?? [];

  const trigger = (
    <ComposerSelectorButton
      className="min-w-0 max-w-40 px-1.5"
      aria-label="选择模型"
      title={current ? `${current.providerId} · ${current.displayName}` : "选择模型"}
      disabled={disabled}
      data-model-picker-trigger
    >
      <ProviderTile providerId={current?.providerId ?? "?"} className="size-4" />
      <span className="truncate">{current ? `${current.providerId} · ${current.displayName}` : "选择模型"}</span>
      <ChevronDown className="size-3.5 shrink-0" />
    </ComposerSelectorButton>
  );

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger render={trigger} />
      <PopoverContent side="top" align="start" sideOffset={8} className="w-[min(26rem,calc(100vw-1.5rem))] gap-0 overflow-hidden p-0" data-model-picker>
        <div className="flex h-[min(19rem,calc(100dvh-6rem))]">
          {/* 左栏：provider 分组（官方渠道在上，我的模型区段附设置入口）。 */}
          <div className="w-[9.5rem] shrink-0 overflow-y-auto border-r border-line-soft py-1.5" role="listbox" aria-label="模型提供方" onKeyDown={handleOptionKeys}>
            {sections.map((section) => (
              <div key={section.label}>
                <p className="px-2.5 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-floor">{section.label}</p>
                {section.groups.map((group) => (
                  <button
                    key={group.key}
                    type="button"
                    role="option"
                    aria-selected={group.key === activeGroup}
                    data-provider={group.providerId}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs transition-colors hover:bg-surface-hover",
                      group.key === activeGroup && "bg-surface-card",
                    )}
                    onClick={() => setActiveGroup(group.key)}
                  >
                    <ProviderTile providerId={group.providerId} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{group.providerId}</span>
                      <span className="block text-[10px] text-ink-muted">{group.models.length} 个模型</span>
                    </span>
                    <ChevronRight className="size-3 shrink-0 text-ink-floor" />
                  </button>
                ))}
                {section.label === "我的模型" ? (
                  <Link href="/settings" className="mx-2 mt-1 block rounded-md px-1 py-1 text-[11px] text-ink-muted underline-offset-2 transition hover:text-ink hover:underline">
                    管理平台密钥 →
                  </Link>
                ) : null}
              </div>
            ))}
            {!sections.length ? <p className="px-3 py-4 text-center text-xs text-ink-muted">暂无可用模型</p> : null}
          </div>
          {/* 右栏：当前 provider 的模型条目（选中态/凭据态原样映射目录字段）。 */}
          <div className="min-w-0 flex-1 overflow-y-auto p-1.5" role="listbox" aria-label="模型列表" onKeyDown={handleOptionKeys}>
            {activeModels.map((model) => <ModelRow key={model.id} model={model} current={model.id === currentModel} onSelect={(id) => { onSelect(id); setOpen(false); }} />)}
            {!activeModels.length ? <p className="px-3 py-4 text-center text-xs text-ink-muted">该分组暂无模型</p> : null}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ModelRow({ model, current, onSelect }: { model: ModelCatalogItem; current: boolean; onSelect: (modelId: string) => void }) {
  const ready = modelCredentialReady(model);
  const line = capabilityLine(model);
  if (!ready) {
    return (
      <div role="option" aria-selected="false" aria-disabled="true" data-model-item={model.id} className="rounded-xl px-2.5 py-2 opacity-60">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[13px] font-semibold text-ink">{model.displayName}</span>
          <ModelCostBadge model={model} />
        </div>
        <p className="mt-0.5 text-[11px] text-ink-muted">
          {line ? `${line} · ` : ""}凭据未就绪 ·{" "}
          <Link href="/settings" className="text-ink underline underline-offset-2 transition hover:opacity-80">去设置页配置密钥</Link>
        </p>
      </div>
    );
  }
  return (
    <button
      type="button"
      role="option"
      aria-selected={current}
      data-model-item={model.id}
      className={cn(
        "flex w-full flex-col gap-0.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-hover",
        current && "bg-surface-card",
      )}
      onClick={() => onSelect(model.id)}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="truncate text-[13px] font-semibold text-ink">{model.displayName}</span>
        <span className="flex shrink-0 items-center gap-1">
          <ModelCostBadge model={model} />
          {current ? <Check className="size-3.5 text-ink" /> : null}
        </span>
      </span>
      {line ? <span className="text-[11px] text-ink-muted">{line}</span> : null}
      <span className="flex items-center gap-1"><ModelVersionBadge model={model} /></span>
    </button>
  );
}

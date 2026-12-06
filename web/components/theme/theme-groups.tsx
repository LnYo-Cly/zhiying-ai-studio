"use client";

import { Moon, Monitor, Sun, type LucideIcon } from "lucide-react";

import type { ThemeMode, ThemeSkin } from "@/lib/theme/theme-store";

/** 明暗模式选项：门户外观入口与画布外观弹层共用同一份文案/顺序。 */
export const THEME_MODE_OPTIONS: readonly { id: ThemeMode; label: string; Icon: LucideIcon }[] = [
  { id: "dark", label: "深色", Icon: Moon },
  { id: "light", label: "浅色", Icon: Sun },
  { id: "system", label: "跟随系统", Icon: Monitor },
];

/** 内置原创皮肤主题包（禁止复制外部产品主题名/文案）。 */
export const THEME_SKIN_OPTIONS: readonly { id: ThemeSkin; label: string; hint: string }[] = [
  { id: "graphite", label: "冷峻石墨", hint: "中性石墨 · 青强调" },
  { id: "ink", label: "水墨宣纸", hint: "宣纸暖白 · 朱砂黛青" },
  { id: "celadon", label: "青瓷云观", hint: "天青瓷白 · 秘色青" },
];

const OPTION_CLASS = "rounded px-2 py-1 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong";

export function ThemeModeGroup({ mode, onChange }: { mode: ThemeMode; onChange: (mode: ThemeMode) => void }) {
  return (
    <>
      <div className="px-1 pb-1.5 text-[11px] font-semibold text-ink-muted">主题模式</div>
      <div className="flex rounded-md border border-line-soft bg-surface-node p-0.5" role="group" aria-label="主题模式">
        {THEME_MODE_OPTIONS.map((item) => (
          <button key={item.id} type="button" aria-pressed={mode === item.id} onClick={() => onChange(item.id)} className={`${OPTION_CLASS} inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap ${mode === item.id ? "bg-surface-hover text-ink" : "text-ink-floor hover:text-ink"}`}>
            <item.Icon className="size-3 shrink-0" aria-hidden="true" />
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}

export function ThemeSkinGroup({ skin, onChange }: { skin: ThemeSkin; onChange: (skin: ThemeSkin) => void }) {
  return (
    <>
      <div className="px-1 pb-1.5 pt-2.5 text-[11px] font-semibold text-ink-muted">皮肤主题包</div>
      <div className="flex flex-col gap-0.5" role="group" aria-label="皮肤主题包">
        {THEME_SKIN_OPTIONS.map((item) => (
          <button key={item.id} type="button" aria-pressed={skin === item.id} onClick={() => onChange(item.id)} className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong ${skin === item.id ? "bg-surface-hover text-ink" : "text-ink-soft hover:bg-surface-hover/60"}`}>
            <span className="text-[12px] font-medium">{item.label}</span>
            <span className="text-[10px] text-ink-floor">{item.hint}</span>
          </button>
        ))}
      </div>
    </>
  );
}

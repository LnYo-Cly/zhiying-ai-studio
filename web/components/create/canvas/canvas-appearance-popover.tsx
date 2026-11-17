"use client";

import { Palette } from "lucide-react";

import { ThemeModeGroup, ThemeSkinGroup } from "@/components/theme/theme-groups";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CANVAS_GRID_OPTIONS, CANVAS_RESULT_LAYOUT_OPTIONS, CANVAS_SURFACE_TONE_OPTIONS, type CanvasAppearance } from "../hooks/use-canvas-appearance";
import { Tip } from "./canvas-toolbar-chrome";

const OPTION_CLASS = "flex-1 rounded px-2 py-1 text-[11px] font-medium transition-colors duration-150";

function OptionGroup<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (id: T) => void }) {
  return (
    <>
      <div className="px-1 pb-1.5 pt-2.5 text-[11px] font-semibold text-ink-muted">{label}</div>
      <div className="flex rounded-md border border-line-soft bg-surface-node p-0.5" role="group" aria-label={label}>
        {options.map((item) => (
          <button key={item.id} type="button" aria-pressed={value === item.id} onClick={() => onChange(item.id)} className={`${OPTION_CLASS} ${value === item.id ? "bg-surface-hover text-ink" : "text-ink-floor hover:text-ink-muted"}`}>{item.label}</button>
        ))}
      </div>
    </>
  );
}

/**
 * 画布外观弹层：明暗模式与皮肤跟全站主题联动；画布底色/网格按当前明暗模式
 * 分别记忆（浅色 default/soft/warm，深色 default/deep/slate）。
 */
export function CanvasAppearancePopover({ appearance, onChange }: { appearance: CanvasAppearance; onChange: (patch: Partial<CanvasAppearance>) => void }) {
  return (
    <Popover>
      <Tip label="画布外观"><PopoverTrigger render={<button type="button" className="grid size-full place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" aria-label="画布外观" aria-haspopup="dialog"><Palette className="size-4" /></button>} /></Tip>
      <PopoverContent side="top" align="center" className="w-[236px] rounded-[12px] p-2 text-ink-soft" data-appearance-panel>
        <ThemeModeGroup mode={appearance.theme} onChange={(theme) => onChange({ theme })} />
        <ThemeSkinGroup skin={appearance.skin} onChange={(skin) => onChange({ skin })} />
        <OptionGroup label="画布底色" value={appearance.surfaceTone} options={CANVAS_SURFACE_TONE_OPTIONS[appearance.resolvedTheme]} onChange={(surfaceTone) => onChange({ surfaceTone })} />
        <OptionGroup label="网格样式" value={appearance.grid} options={CANVAS_GRID_OPTIONS} onChange={(grid) => onChange({ grid })} />
        <OptionGroup label="批量结果排布" value={appearance.resultLayout} options={CANVAS_RESULT_LAYOUT_OPTIONS} onChange={(resultLayout) => onChange({ resultLayout })} />
      </PopoverContent>
    </Popover>
  );
}

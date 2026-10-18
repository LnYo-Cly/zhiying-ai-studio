"use client";

import { toast } from "@/components/ui/toast";

/**
 * Composer 起手预设 chips：按宿主业务注入（图片节点三视图、任务条业务起手）。
 * 仅空输入时预填；非空 toast 提示（不覆盖用户输入）。
 * compact = 图片面板动作行右对齐的「预设 · 三视图」摘要（无边框，仅文字 + hover）。
 */
export interface ComposerPreset {
  label: string;
  prompt: string;
}

export const IMAGE_PRESETS: ComposerPreset[] = [
  {
    label: "三视图",
    prompt: "角色三视图设定图：同一角色正面、侧面、背面全身像，白色背景，统一光源，比例准确，风格一致",
  },
];

export function ComposerPresetChips({ prompt, presets = IMAGE_PRESETS, onPrefill, compact = false }: {
  prompt: string;
  presets?: ComposerPreset[];
  onPrefill: (text: string) => void;
  compact?: boolean;
}) {
  if (!presets.length) return null;
  const prefill = (preset: ComposerPreset) => {
    if (prompt.trim()) { toast.add({ title: "输入框已有内容" }); return; }
    onPrefill(preset.prompt);
  };
  if (compact) {
    return (
      <div className="ml-auto flex shrink-0 items-center gap-1" data-composer-presets data-composer-preset-summary>
        <span className="text-[9px] font-bold uppercase tracking-wider text-ink-floor">预设</span>
        {presets.map((preset) => (
          <span key={preset.label} className="flex items-center gap-1">
            <span aria-hidden="true" className="text-[10px] text-ink-floor/60">·</span>
            <button
              type="button"
              title={`预填「${preset.label}」提示词`}
              className="rounded px-1 text-[10px] text-ink-soft transition-colors hover:bg-surface-hover hover:text-accent-info"
              onClick={() => prefill(preset)}
            >
              {preset.label}
            </button>
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="flex shrink-0 items-center gap-1 pb-1" data-composer-presets>
      <span className="text-[9px] font-bold uppercase tracking-wider text-ink-floor">预设</span>
      {presets.map((preset) => (
        <button
          key={preset.label}
          type="button"
          className="rounded-full border border-line-strong bg-surface-hover/50 px-2 py-px text-[10px] text-ink-soft transition hover:border-accent-info/50 hover:text-accent-info"
          onClick={() => prefill(preset)}
        >
          {preset.label}
        </button>
      ))}
    </div>
  );
}

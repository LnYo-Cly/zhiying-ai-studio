"use client";

/**
 * Composer 起手预设 chips：按宿主业务注入（图片节点三视图、任务条业务起手）。
 * 仅空输入时预填；非空 toast 提示（不覆盖用户输入）。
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

export function ComposerPresetChips({ prompt, presets = IMAGE_PRESETS, onPrefill }: {
  prompt: string;
  presets?: ComposerPreset[];
  onPrefill: (text: string) => void;
}) {
  // 预设只在空输入时出现一行（起手引导）；有内容即让位，不再 toast 拦截。
  if (!presets.length || prompt.trim()) return null;
  return (
    <div className="flex shrink-0 items-center gap-1 px-2 pb-1" data-composer-presets>
      {presets.map((preset) => (
        <button
          key={preset.label}
          type="button"
          className="rounded-full border border-line-strong bg-surface-hover/50 px-2 py-px text-xs text-ink-soft transition hover:border-accent-info/50 hover:text-accent-info"
          onClick={() => onPrefill(preset.prompt)}
        >
          {preset.label}
        </button>
      ))}
    </div>
  );
}

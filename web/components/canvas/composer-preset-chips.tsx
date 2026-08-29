"use client";

import { toast } from "@/components/ui/toast";

/**
 * Composer prompt 预设 chips（仅图片节点）：三视图等起手模板。
 * 仅空输入时预填；非空 toast 提示（不覆盖用户输入）。
 */
const IMAGE_PRESETS: { label: string; prompt: string }[] = [
  {
    label: "三视图",
    prompt: "角色三视图设定图：同一角色正面、侧面、背面全身像，白色背景，统一光源，比例准确，风格一致",
  },
];

export function ComposerPresetChips({ prompt, onPrefill }: {
  prompt: string;
  onPrefill: (text: string) => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1 pb-1" data-composer-presets>
      <span className="text-[9px] font-bold uppercase tracking-wider text-ink-floor">预设</span>
      {IMAGE_PRESETS.map((preset) => (
        <button
          key={preset.label}
          type="button"
          className="rounded-full border border-line-strong bg-surface-hover/50 px-2 py-px text-[10px] text-ink-soft transition hover:border-accent-info/50 hover:text-accent-info"
          onClick={() => {
            if (prompt.trim()) { toast.add({ title: "输入框已有内容" }); return; }
            onPrefill(preset.prompt);
          }}
        >
          {preset.label}
        </button>
      ))}
    </div>
  );
}

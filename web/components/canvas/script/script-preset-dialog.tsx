"use client";

import { useMemo, useState } from "react";
import { Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { buildPresetDocPrompt } from "@/lib/zhiying/script-doc";
import { draftFromPreset, presetById, SCRIPT_PRESET_TOP8, type ScriptPresetDraft } from "@/lib/zhiying/script-presets";

/**
 * 剧本设定器（LibTV 1.5「爆款预设」对齐）：
 * 左列题材列表 + 中部圆形预览 + 结构化参数表（受众/角色/时代/看点/画风/集数）+ 融合题材 chips。
 * 「确认」把结构化参数组装成设定文档 prompt，走既有 Agent 会话发送（不做本地假生成）。
 */

export interface ScriptPresetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 确认 → 已组装的 agent prompt（调用方 send）。 */
  onSubmit: (prompt: string) => void;
}

type DraftTextKey = Exclude<keyof ScriptPresetDraft, "episodes">;

const DRAFT_FIELDS: Array<{ key: DraftTextKey; label: string; placeholder?: string }> = [

  { key: "audience", label: "目标受众", placeholder: "给谁看" },
  { key: "protagonist", label: "角色设定", placeholder: "主角是谁、什么性格" },
  { key: "era", label: "时代背景", placeholder: "故事发生在什么时空" },
  { key: "hooks", label: "核心看点", placeholder: "爽点/钩子链条" },
  { key: "artStyle", label: "画风", placeholder: "视觉风格" },
];

export function ScriptPresetDialog({ open, onOpenChange, onSubmit }: ScriptPresetDialogProps) {
  const [presetId, setPresetId] = useState(SCRIPT_PRESET_TOP8[0].id);
  const [fusionId, setFusionId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ScriptPresetDraft>(() => draftFromPreset(SCRIPT_PRESET_TOP8[0]));

  const preset = presetById(presetId) ?? SCRIPT_PRESET_TOP8[0];
  const fusion = fusionId ? presetById(fusionId) : undefined;

  const selectPreset = (id: string) => {
    const next = presetById(id);
    if (!next) return;
    setPresetId(id);
    setDraft(draftFromPreset(next));
    if (fusionId === id) setFusionId(null);
  };

  const patch = (key: DraftTextKey, value: string) => setDraft((prev) => ({ ...prev, [key]: value }));
  const patchEpisodes = (value: string) => setDraft((prev) => ({ ...prev, episodes: Math.max(1, Number(value) || prev.episodes) }));

  const confirm = () => {
    onSubmit(buildPresetDocPrompt({ genre: preset.title, fusionGenre: fusion?.title, ...draft }));
    onOpenChange(false);
  };

  const fusionOptions = useMemo(() => SCRIPT_PRESET_TOP8.filter((item) => item.id !== presetId), [presetId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl gap-0 overflow-hidden p-0 sm:max-w-3xl" showCloseButton={false}>
        <DialogHeader className="border-b border-line-soft px-4 py-3">
          <DialogTitle className="flex items-center gap-2 text-sm">
            <Sparkles className="size-4 text-accent-primary" />
            剧本设定器
            <span className="text-[11px] font-normal text-ink-muted">从爆款预设开始 · 参数确认后由 Agent 生成设定文档</span>
          </DialogTitle>
        </DialogHeader>
        <div className="flex min-h-0">
          {/* 题材列表 */}
          <aside className="flex w-44 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-line-soft p-2">
            {SCRIPT_PRESET_TOP8.map((item) => (
              <button
                key={item.id}
                type="button"
                data-preset-option={item.id}
                onClick={() => selectPreset(item.id)}
                className={cn(
                  "rounded-lg px-2.5 py-2 text-left transition",
                  item.id === presetId ? "bg-surface-hover text-ink-soft" : "text-ink-muted hover:bg-surface-hover/60",
                )}
              >
                <div className="text-xs font-medium">{item.title}</div>
                <div className="mt-0.5 line-clamp-1 text-[11px] text-ink-floor">{item.tagline}</div>
              </button>
            ))}
          </aside>
          {/* 参数区 */}
          <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className={cn("flex size-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-base font-semibold text-white", preset.tint)}>
                {preset.title.slice(0, 2)}
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-ink-soft">{preset.title}</div>
                <div className="truncate text-[11px] text-ink-muted">{preset.tagline}</div>
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-1.5">
                <span className="text-[11px] text-ink-muted">集数</span>
                <Input
                  type="number"
                  min={1}
                  value={draft.episodes}
                  onChange={(event) => patchEpisodes(event.target.value)}
                  className="h-7 w-16 text-xs"
                />
              </div>
            </div>
            {/* 题材融合 */}
            <div>
              <div className="mb-1 text-[11px] text-ink-muted">融合题材（可选一个）</div>
              <div className="flex flex-wrap gap-1.5">
                {fusionOptions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-fusion-option={item.id}
                    onClick={() => setFusionId(fusionId === item.id ? null : item.id)}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] transition",
                      fusionId === item.id
                        ? "border-accent-primary/60 bg-accent-primary/10 text-accent-primary"
                        : "border-line-soft text-ink-muted hover:border-line-strong hover:text-ink-soft",
                    )}
                  >
                    {item.title}
                  </button>
                ))}
              </div>
            </div>
            {/* 结构化参数 */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              {DRAFT_FIELDS.map(({ key, label, placeholder }) => (
                <label key={key} className={cn("flex flex-col gap-1", key === "hooks" || key === "protagonist" ? "col-span-2" : "")}>
                  <span className="text-[11px] text-ink-muted">{label}</span>
                  <Input value={draft[key]} placeholder={placeholder} onChange={(event) => patch(key, event.target.value)} className="h-7 text-xs" />
                </label>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter className="border-line-soft">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>取消</Button>
          <Button size="sm" data-preset-confirm onClick={confirm}>确认，交给 Agent 生成设定文档</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

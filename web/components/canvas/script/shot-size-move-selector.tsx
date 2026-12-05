"use client";

import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  CAMERA_MOVE_GLYPHS, CAMERA_MOVE_LABELS, CAMERA_MOVE_PRESETS, SHOT_SIZE_LABELS,
} from "@/lib/zhiying/script-storyboard";
import type { CameraMove, ShotSize } from "@/lib/zhiying/workflow-types";

/** 景别×运镜 组合 chips（一个 Popover 编辑；运镜带图形语言箭头）。
 * 详情抽屉 ShotCard 与卡上镜行共用同一件。 */
export function ShotSizeMoveSelector({ shotSize, cameraMove, onChange, onPreset }: {
  shotSize: ShotSize; cameraMove: CameraMove;
  onChange: (size: ShotSize, move: CameraMove) => void;
  onPreset: (preset: (typeof CAMERA_MOVE_PRESETS)[number]) => void;
}) {
  const [open, setOpen] = useState(false);
  const Cell = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) => <button type="button" className={`rounded px-1.5 py-1 text-[11px] transition ${active ? "bg-primary text-primary-foreground font-bold" : "text-ink-soft hover:bg-surface-hover"}`} onClick={onClick}>{children}</button>;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={(
        <button type="button" className="flex shrink-0 items-center gap-1" aria-label="景别运镜" />
      )}>
        <span className="rounded-full border border-line-strong bg-surface-hover/50 px-2 py-0.5 text-[11px] text-ink-soft hover:bg-surface-hover">
          {SHOT_SIZE_LABELS[shotSize]}
        </span>
        <span className="flex items-center gap-0.5 rounded-full border border-line-strong bg-surface-hover/50 px-2 py-0.5 text-[11px] text-ink-soft hover:bg-surface-hover">
          <span className="text-[11px] leading-none text-accent-info" data-shot-move-glyph>{CAMERA_MOVE_GLYPHS[cameraMove] ?? "·"}</span>
          {CAMERA_MOVE_LABELS[cameraMove]}
        </span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        <div className="grid grid-cols-2 gap-3">
          {([["景别", SHOT_SIZE_LABELS, shotSize], ["运镜", CAMERA_MOVE_LABELS, cameraMove]] as const).map(([title, labels, current]) => (
            <div key={title} className="flex flex-col gap-0.5">
              <span className="mb-0.5 text-[11px] font-bold uppercase tracking-wider text-ink-floor">{title}</span>
              {Object.entries(labels).map(([value, label]) => (
                <Cell key={value} active={current === value} onClick={() => onChange(
                  (title === "景别" ? value : shotSize) as ShotSize,
                  (title === "运镜" ? value : cameraMove) as CameraMove,
                )}>{label}</Cell>
              ))}
            </div>
          ))}
        </div>
        <div className="mt-2 border-t border-line-soft pt-1.5">
          <span className="mb-0.5 block text-[11px] font-bold uppercase tracking-wider text-ink-floor">电影感运镜预设（点选 = 运镜 + 运动描述）</span>
          <div className="grid grid-cols-3 gap-0.5">
            {CAMERA_MOVE_PRESETS.map((preset) => (
              <button key={preset.id} type="button" className="rounded px-1.5 py-1 text-left text-[11px] text-ink-soft transition hover:bg-surface-hover" onClick={() => onPreset(preset)} title={preset.promptFragment}>
                {preset.label}<span className="ml-1 text-[11px] text-ink-floor">{"●".repeat(preset.intensity)}</span>
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-[11px] text-ink-floor">机位/焦距在「高级」区设置。</p>
      </PopoverContent>
    </Popover>
  );
}

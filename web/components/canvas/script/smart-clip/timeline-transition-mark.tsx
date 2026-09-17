"use client";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MAX_TRANSITION_MS, MIN_TRANSITION_MS, type TrackClip } from "./timeline-model";

/**
 * 转场菱形：视频轨内相邻（贴边/重叠）clip 对的重叠中点，点击开 Popover 设硬切/叠化与时长。
 * 绝对定位在 lane 内（left = 中点 × pxPerSec）。
 */
export function TimelineTransitionMark({ clip, next, x, pxPerSec: _pxPerSec, readOnly, onSet }: {
  clip: TrackClip;
  next: TrackClip;
  /** 中点 timeline 秒 → lane 内像素由外层算好传入 left */
  x: number;
  pxPerSec: number;
  readOnly?: boolean;
  onSet: (patch: { transitionOut: "cut" | "dissolve"; transitionMs?: number }, tag?: string) => void;
}) {
  const dissolve = clip.transitionOut === "dissolve";
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={`${clip.title} 与 ${next.title} 转场`}
            data-timeline-transition={clip.id}
            disabled={readOnly}
            className={`absolute z-20 size-3 -translate-x-1/2 rotate-45 rounded-[2px] border disabled:pointer-events-none ${dissolve ? "border-accent-info/70 bg-accent-info/80" : "border-line-strong bg-surface-input hover:bg-surface-node"}`}
            style={{ left: x, top: "50%", marginTop: -6 }}
            onPointerDown={(e) => e.stopPropagation()}
          />
        }
      />
      <PopoverContent className="w-52" align="start">
        <div className="flex flex-col gap-2">
          <p className="text-[11px] font-bold text-ink">{clip.title} → {next.title}</p>
          <div className="flex gap-1.5">
            <Button type="button" size="sm" variant={dissolve ? "ghost" : "secondary"} className="flex-1 text-xs" onClick={() => onSet({ transitionOut: "cut" })}>硬切</Button>
            <Button type="button" size="sm" variant={dissolve ? "secondary" : "ghost"} className="flex-1 text-xs" onClick={() => onSet({ transitionOut: "dissolve" })}>叠化</Button>
          </div>
          {dissolve ? (
            <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
              时长 <span className="tabular-nums text-ink">{clip.transitionMs}ms</span>
              <input type="range" min={MIN_TRANSITION_MS} max={MAX_TRANSITION_MS} step={50} value={clip.transitionMs} onChange={(e) => onSet({ transitionOut: "dissolve", transitionMs: Number(e.target.value) }, `trms:${clip.id}`)} aria-label="叠化时长（毫秒）" />
            </label>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

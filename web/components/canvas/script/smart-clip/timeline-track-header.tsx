"use client";

import type { PointerEvent as ReactPointerEvent } from "react";
import { Eye, EyeOff, Lock, LockOpen, Volume2, VolumeX } from "lucide-react";
import { TRACK_KIND_LABELS, type TimelineTrack } from "./timeline-model";

export const TRACK_HEADER_WIDTH = 116;

/** 轨道头：sticky 左列，轨名 + 静音/隐藏/锁定开关 + 底部高度拖拽手柄。 */
export function TimelineTrackHeader({ track, height, readOnly, onFlag, onResizeStart }: {
  track: TimelineTrack;
  height: number;
  readOnly?: boolean;
  onFlag: (patch: Partial<Pick<TimelineTrack, "muted" | "hidden" | "locked">>) => void;
  onResizeStart: (e: ReactPointerEvent<HTMLDivElement>, base: number) => void;
}) {
  return (
    <div data-track-header className="sticky left-0 z-20 flex shrink-0 flex-col justify-between border-r border-line-soft bg-surface-panel/95 px-1.5 py-1" style={{ width: TRACK_HEADER_WIDTH }} onPointerDown={(e) => e.stopPropagation()}>
      <span className="flex items-center gap-1 truncate text-[10px] font-bold text-ink-soft" title={track.name}>
        <span className="shrink-0 rounded-sm bg-surface-input px-1 text-[8px] font-semibold text-ink-floor">{TRACK_KIND_LABELS[track.kind]}</span>
        <span className="truncate">{track.name}</span>
      </span>
      <div className="flex items-center gap-0.5">
        <FlagButton active={track.muted} label={track.muted ? "取消静音" : "静音"} disabled={readOnly} onClick={() => onFlag({ muted: !track.muted })}>{track.muted ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}</FlagButton>
        <FlagButton active={track.hidden} label={track.hidden ? "取消隐藏" : "隐藏"} disabled={readOnly} onClick={() => onFlag({ hidden: !track.hidden })}>{track.hidden ? <EyeOff className="size-3" /> : <Eye className="size-3" />}</FlagButton>
        <FlagButton active={track.locked} label={track.locked ? "解锁" : "锁定"} disabled={readOnly} onClick={() => onFlag({ locked: !track.locked })}>{track.locked ? <Lock className="size-3" /> : <LockOpen className="size-3" />}</FlagButton>
      </div>
      {!readOnly ? (
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-1 cursor-row-resize touch-none hover:bg-accent-info/30" onPointerDown={(e) => onResizeStart(e, height)} />
      ) : null}
    </div>
  );
}

function FlagButton({ active, label, disabled, onClick, children }: { active: boolean; label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={active} aria-label={label} title={label} disabled={disabled} onClick={onClick} className={`grid size-5 place-items-center rounded ${active ? "bg-surface-hover text-ink" : "text-ink-floor hover:bg-surface-hover hover:text-ink"} disabled:pointer-events-none disabled:opacity-40`}>
      {children}
    </button>
  );
}

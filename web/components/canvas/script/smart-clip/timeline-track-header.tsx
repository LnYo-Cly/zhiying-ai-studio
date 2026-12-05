"use client";

import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { Captions, Download, Ellipsis, Eye, EyeOff, Lock, LockOpen, Trash2, Upload, Volume2, VolumeX } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TRACK_KIND_LABELS, type TimelineTrack } from "./timeline-model";

export const TRACK_HEADER_WIDTH = 116;

const TRACK_KIND_DOT: Record<TimelineTrack["kind"], string> = {
  video: "bg-accent-info",
  audio: "bg-accent-success",
  caption: "bg-accent-warning",
};

/**
 * 轨道头：sticky 左列，轨名 + 静音/隐藏/锁定开关 + ⋯轨管理菜单（caption 轨加字幕、删除轨道）
 * + 底部高度拖拽手柄。
 */
export function TimelineTrackHeader({ track, height, readOnly, onFlag, onResizeStart, onAddCaption, onImportSrt, onExportSrt, hasCaptions, onRemove }: {
  track: TimelineTrack;
  height: number;
  readOnly?: boolean;
  onFlag: (patch: Partial<Pick<TimelineTrack, "muted" | "hidden" | "locked">>) => void;
  onResizeStart: (e: ReactPointerEvent<HTMLDivElement>, base: number) => void;
  /** caption 轨：在播放头处加一条字幕条目 */
  onAddCaption?: () => void;
  /** caption 轨：导入 .srt 字幕文件 */
  onImportSrt?: (srtText: string) => void;
  /** caption 轨：导出当前轨道 .srt 字幕 */
  onExportSrt?: () => void;
  hasCaptions?: boolean;
  /** 删除整条轨道（含其 clips；编辑历史可撤销） */
  onRemove?: () => void;
}) {
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const canOpenMenu = (!readOnly && Boolean(onAddCaption || onImportSrt || onRemove)) || Boolean(onExportSrt && hasCaptions);

  return (
    <div data-track-header data-track-kind={track.kind} className="sticky left-0 z-20 flex shrink-0 flex-col justify-between border-r border-line-soft bg-surface-panel/95 px-2 py-1" style={{ width: TRACK_HEADER_WIDTH }} onPointerDown={(e) => e.stopPropagation()}>
      <span className="flex items-center gap-1.5 truncate text-[11px] font-bold text-ink-soft" title={`${TRACK_KIND_LABELS[track.kind]} · ${track.name}`}>
        <span className={`size-1.5 shrink-0 rounded-full ${TRACK_KIND_DOT[track.kind]}`} aria-hidden="true" />
        <span className="truncate">{track.name}</span>
      </span>
      <div className="flex items-center gap-0.5">
        <FlagButton active={track.muted} activeTone="text-accent-danger bg-accent-danger/10" label={track.muted ? "取消静音" : "静音"} disabled={readOnly} onClick={() => onFlag({ muted: !track.muted })}>{track.muted ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}</FlagButton>
        <FlagButton active={track.hidden} activeTone="text-accent-warning bg-accent-warning/10" label={track.hidden ? "取消隐藏" : "隐藏"} disabled={readOnly} onClick={() => onFlag({ hidden: !track.hidden })}>{track.hidden ? <EyeOff className="size-3" /> : <Eye className="size-3" />}</FlagButton>
        <FlagButton active={track.locked} activeTone="text-accent-info bg-accent-info/10" label={track.locked ? "解锁" : "锁定"} disabled={readOnly} onClick={() => onFlag({ locked: !track.locked })}>{track.locked ? <Lock className="size-3" /> : <LockOpen className="size-3" />}</FlagButton>
        {canOpenMenu ? (
          <Popover>
            <PopoverTrigger
              render={
                <button
                  type="button" aria-label={`${track.name} 轨道操作`} title="轨道操作"
                  className="grid size-5 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink"
                />
              }
            >
              <Ellipsis className="size-3" />
            </PopoverTrigger>
            <PopoverContent className="w-44 gap-1 p-1.5" align="start" side="right">
              <p className="px-1 pb-0.5 text-[11px] font-bold text-ink-floor">{track.name}</p>
              {!readOnly && track.kind === "caption" && onAddCaption ? (
                <button
                  type="button" data-track-add-caption onClick={onAddCaption}
                  className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-[11px] text-ink-soft hover:bg-surface-hover"
                >
                  <Captions className="size-3" /> 在播放头加字幕
                </button>
              ) : null}
              {!readOnly && track.kind === "caption" && onImportSrt ? (
                <button
                  type="button" data-track-import-srt onClick={() => srtInputRef.current?.click()}
                  className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-[11px] text-ink-soft hover:bg-surface-hover"
                >
                  <Upload className="size-3" /> 导入 .srt 字幕
                </button>
              ) : null}
              {track.kind === "caption" && onExportSrt ? (
                <button
                  type="button" data-track-export-srt disabled={!hasCaptions} onClick={onExportSrt}
                  className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-[11px] text-ink-soft hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-40"
                >
                  <Download className="size-3" /> 导出 .srt 字幕
                </button>
              ) : null}
              {!readOnly && onRemove ? (
                <button
                  type="button" data-track-remove onClick={onRemove}
                  className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-[11px] text-accent-danger hover:bg-accent-danger/10"
                >
                  <Trash2 className="size-3" /> 删除轨道
                </button>
              ) : null}
            </PopoverContent>
          </Popover>
        ) : null}
      </div>
      {!readOnly && track.kind === "caption" && onImportSrt ? (
        <input
          ref={srtInputRef}
          type="file"
          accept=".srt,text/plain"
          className="hidden"
          aria-label="选择 SRT 字幕文件"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            void file.text().then((text) => onImportSrt(text));
          }}
        />
      ) : null}
      {!readOnly ? (
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-1 cursor-row-resize touch-none hover:bg-accent-info/30" onPointerDown={(e) => onResizeStart(e, height)} />
      ) : null}
    </div>
  );
}

function FlagButton({ active, activeTone = "bg-surface-hover text-ink", label, disabled, onClick, children }: { active: boolean; activeTone?: string; label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={active} aria-label={label} title={label} disabled={disabled} onClick={onClick} className={`grid size-5 place-items-center rounded transition-colors ${active ? activeTone : "text-ink-floor hover:bg-surface-hover hover:text-ink"} disabled:pointer-events-none disabled:opacity-40`}>
      {children}
    </button>
  );
}

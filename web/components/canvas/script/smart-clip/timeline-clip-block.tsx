"use client";

import { memo, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { Film, ImageIcon, Music } from "lucide-react";
import { clipDuration, type TrackClip, type TrackKind } from "./timeline-model";
import { clipDurationLabel } from "./timeline-gestures";
import { DeliveryImage, DeliveryVideo } from "@/components/canvas/asset-delivery-media";

export type ClipGestureMode = "move" | "in" | "out";

/**
 * 轨道 clip 块（v2 自由定位版）：绝对落位由外层 lane 的 left/width 决定，块本体只渲染内容。
 * pointerdown 上报手势起点（mode=in/out/move + 源素材时长），拖动/吸附/跨轨判定全程在
 * timeline-canvas 的手势机里 DOM 直写，这里不做 per-frame React 渲染。
 */
function ClipBlockImpl({ clip, trackKind, pxPerSec, selected, readOnly, onGestureStart }: {
  clip: TrackClip;
  trackKind: TrackKind;
  pxPerSec: number;
  selected: boolean;
  readOnly?: boolean;
  onGestureStart: (event: ReactPointerEvent<HTMLDivElement>, clip: TrackClip, mode: ClipGestureMode, maxSourceSeconds?: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaType = clip.mediaType ?? (trackKind === "audio" ? "audio" : trackKind === "caption" ? "caption" : "video");
  const width = Math.max(6, clipDuration(clip) * pxPerSec);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation(); // 不触发背景 seek
    if (e.button !== 0 || readOnly) return;
    const handle = (e.target as HTMLElement).dataset.handle;
    const mode: ClipGestureMode = handle === "in" || handle === "out" ? handle : "move";
    const value = videoRef.current?.duration;
    onGestureStart(e, clip, mode, Number.isFinite(value) ? value : undefined);
  };

  return (
    <div
      data-timeline-clip={clip.id}
      className={`absolute bottom-1 top-1 flex touch-none select-none flex-col overflow-hidden rounded-md border text-xs transition-colors ${
        selected ? "z-10 border-accent-info/70 ring-1 ring-accent-info/50" : "border-line-soft hover:border-line-strong"
      } ${mediaType === "caption" ? "bg-surface-input/80" : "bg-surface-node/70"}`}
      style={{ left: clip.start * pxPerSec, width }}
      onPointerDown={onPointerDown}
    >
      {mediaType === "video" ? (
        clip.srcUrl
          ? <DeliveryVideo ref={videoRef} src={clip.srcUrl} assetId={clip.assetId} muted preload="metadata" className="min-h-0 w-full flex-1 bg-surface-deep object-cover" />
          : <div className="grid min-h-0 w-full flex-1 place-items-center bg-surface-deep"><Film className="size-3.5 text-ink-muted" aria-hidden /></div>
      ) : mediaType === "image" ? (
        clip.srcUrl
          ? <DeliveryImage src={clip.srcUrl} assetId={clip.assetId} alt="" draggable={false} className="min-h-0 w-full flex-1 bg-surface-deep object-cover" />
          : <div className="grid min-h-0 w-full flex-1 place-items-center bg-surface-deep"><ImageIcon className="size-3.5 text-ink-muted" aria-hidden /></div>
      ) : mediaType === "audio" ? (
        <div className="flex min-h-0 flex-1 items-center gap-1.5 px-2">
          <Music className="size-3 shrink-0 text-accent-info" aria-hidden />
          <span
            className="h-3.5 min-w-0 flex-1 rounded-sm"
            style={{ background: "repeating-linear-gradient(90deg, color-mix(in srgb, var(--ac-info) 45%, transparent) 0 2px, transparent 2px 5px)" }}
            aria-hidden
          />
        </div>
      ) : (
        <p className="flex min-h-0 flex-1 items-center truncate px-2 text-[11px] leading-4 text-ink-soft">{clip.text || clip.title}</p>
      )}
      {mediaType !== "caption" ? (
        <div className="flex items-center gap-1 bg-surface-deep/60 px-1.5 py-1">
          <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-ink">{clip.title}</span>
          <span className="shrink-0 text-[11px] tabular-nums text-ink-muted" data-timeline-clip-duration>{clipDurationLabel(clip)}</span>
          {clip.transitionOut === "dissolve" ? (
            <span className="shrink-0 rounded-sm bg-accent-info/20 px-1 text-[11px] text-accent-info" title={`叠化出 ${clip.transitionMs}ms`}>叠化</span>
          ) : null}
          {mediaType === "audio" && clip.volume !== undefined ? (
            <span className="shrink-0 text-[11px] tabular-nums text-ink-floor">{Math.round(clip.volume * 100)}%</span>
          ) : null}
        </div>
      ) : null}
      {!readOnly ? (
        <>
          <div data-handle="in" className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-ew-resize bg-accent-info/0 hover:bg-accent-info/50" aria-hidden />
          <div data-handle="out" className="absolute inset-y-0 right-0 z-10 w-1.5 cursor-ew-resize bg-accent-info/0 hover:bg-accent-info/50" aria-hidden />
        </>
      ) : null}
    </div>
  );
}

export const TimelineClipBlock = memo(ClipBlockImpl);

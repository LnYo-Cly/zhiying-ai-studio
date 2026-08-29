"use client";

import { memo, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { clipDuration, type TimelineClip } from "./timeline-model";

/** 拖拽激活阈值（px）：以内视为点击选中，以外才进入拖拽/trim。 */
const DRAG_THRESHOLD_PX = 8;

/**
 * 视频轨 clip 块：主体按住横移=拖拽排序（越过邻块半宽即换位）、两端手柄=trim。
 * 拖拽全程 DOM 直写（transform/width + 实时时长标签），pointer up 才提交 model；
 * trim-in 拖拽时右缘锚定（translateX+缩宽），trim-out 时左缘锚定（只改宽），
 * 提交后磁序重排的回弹是磁性时间线的固有行为。
 */
function ClipBlockImpl({
  clip, index, pxPerSec, selected, marginLeft, durations, onSelect, onReorder, onTrim,
}: {
  clip: TimelineClip;
  index: number;
  pxPerSec: number;
  selected: boolean;
  /** 与前一镜 dissolve 的重叠（负值 margin） */
  marginLeft: number;
  /** 全轨各块时长（换位判定用邻块宽度） */
  durations: number[];
  onSelect: (id: string) => void;
  onReorder: (from: number, to: number) => void;
  onTrim: (id: string, patch: { inPoint?: number; outPoint?: number }, maxSourceSeconds?: number) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const dragRef = useRef<{ mode: "move" | "in" | "out"; startX: number; moved: boolean } | null>(null);
  const width = clipDuration(clip) * pxPerSec;

  const sourceDuration = () => {
    const value = videoRef.current?.duration;
    return Number.isFinite(value) ? value : undefined;
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation(); // 不触发背景 seek
    const handle = (e.target as HTMLElement).dataset.handle;
    dragRef.current = { mode: handle === "in" || handle === "out" ? handle : "move", startX: e.clientX, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = rootRef.current;
    if (!drag || !el) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved) {
      if (Math.abs(dx) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
    }
    const dxSec = dx / pxPerSec;
    if (drag.mode === "move") el.style.transform = `translateX(${dx}px)`;
    else if (drag.mode === "out") el.style.width = `${Math.max(0.5 * pxPerSec, width + dx)}px`;
    else {
      el.style.width = `${Math.max(0.5 * pxPerSec, width - dx)}px`;
      el.style.transform = `translateX(${dx}px)`;
    }
    if (drag.mode !== "move" && labelRef.current) {
      const live = drag.mode === "out" ? clipDuration(clip) + dxSec : clipDuration(clip) - dxSec;
      labelRef.current.textContent = `${Math.max(0.5, live).toFixed(1)}s`;
    }
  };

  /** 拖拽横移的落点：向右/左逐块累计宽度，越过邻块半宽即计入一档。 */
  const dropIndex = (dx: number) => {
    let to = index;
    let remain = dx;
    for (let j = index + 1; j < durations.length && remain > (durations[j] * pxPerSec) / 2; j++) {
      to = j;
      remain -= durations[j] * pxPerSec;
    }
    for (let j = index - 1; j >= 0 && -remain > (durations[j] * pxPerSec) / 2; j--) {
      to = j;
      remain += durations[j] * pxPerSec;
    }
    return to;
  };

  const finish = (e: ReactPointerEvent<HTMLDivElement>, commit = true) => {
    const drag = dragRef.current;
    dragRef.current = null;
    const el = rootRef.current;
    if (!drag || !el) return;
    const dx = commit ? e.clientX - drag.startX : 0;
    const dxSec = dx / pxPerSec;
    // 手动还原受控样式（React 对未变化的 style/文本不会重设）
    el.style.transform = "";
    el.style.width = `${width}px`;
    if (labelRef.current) labelRef.current.textContent = `${clipDuration(clip).toFixed(1)}s`;
    if (!drag.moved) {
      if (commit && drag.mode === "move") onSelect(clip.id); // 未越阈值 = 点击选中
      return;
    }
    if (!commit) return; // pointercancel：只还原样式不提交
    if (drag.mode === "out") onTrim(clip.id, { outPoint: clip.outPoint + dxSec }, sourceDuration());
    else if (drag.mode === "in") onTrim(clip.id, { inPoint: clip.inPoint + dxSec }, sourceDuration());
    else onReorder(index, dropIndex(dx));
  };

  return (
    <div
      ref={rootRef}
      data-timeline-clip={clip.id}
      className={`relative flex shrink-0 touch-none select-none flex-col overflow-hidden rounded-md border bg-surface-node/70 text-xs transition-colors ${
        selected ? "border-sky-400/70 ring-1 ring-accent-info/50" : "border-line-soft hover:border-line-strong"
      }`}
      style={{ width, ...(marginLeft ? { marginLeft } : {}) }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finish(e)}
      onPointerCancel={(e) => finish(e, false)}
    >
      <video ref={videoRef} src={clip.srcUrl} muted preload="metadata" className="min-h-0 w-full flex-1 bg-black object-cover" />
      <div className="flex items-center gap-1 bg-surface-deep/60 px-1.5 py-1">
        <span className="min-w-0 flex-1 truncate text-[10px] font-bold text-ink">{clip.title}</span>
        <span ref={labelRef} className="shrink-0 text-[9px] tabular-nums text-ink-muted" data-timeline-clip-duration>
          {clipDuration(clip).toFixed(1)}s
        </span>
        {clip.transitionOut === "dissolve" ? (
          <span className="shrink-0 rounded-sm bg-accent-info/20 px-1 text-[9px] text-accent-info" title={`叠化出 ${clip.transitionMs}ms`}>叠化</span>
        ) : null}
      </div>
      <div data-handle="in" className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-ew-resize bg-accent-info/0 hover:bg-accent-info/50" aria-hidden />
      <div data-handle="out" className="absolute inset-y-0 right-0 z-10 w-1.5 cursor-ew-resize bg-accent-info/0 hover:bg-accent-info/50" aria-hidden />
    </div>
  );
}

export const TimelineClipBlock = memo(ClipBlockImpl);

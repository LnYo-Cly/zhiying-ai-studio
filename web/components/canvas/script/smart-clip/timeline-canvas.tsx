"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { Music } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatTimecode } from "../film-tab";
import { TimelineClipBlock } from "./timeline-clip-block";
import {
  clipDuration, clipStarts, MAX_TRANSITION_MS, MIN_TRANSITION_MS, reorderClip, trimClip, updateClip,
  type TimelineProject, type TimelineSelection,
} from "./timeline-model";

/** 刻度尺步长候选（秒）：取首个像素间距 ≥56px 的档位，随 zoom 自适应。 */
const RULER_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
const RULER_HEIGHT = 20;
const LANE_HEIGHT = 104;

/**
 * 时间轨道画布：刻度尺 + 单视频轨（clip 块磁序排布，dissolve 负边距重叠）+ BGM 窄轨 +
 * 转场菱形 + 播放头线（预览 rAF 直写 transform，不走 React 逐帧渲染）。
 * 纵向滚轮 = 缩放（20–200px/s，光标时间锚定）；横向手势/滚轮留给原生滚动。
 */
export function TimelineCanvas({ project, pxPerSec, selectedClipId, bgmSelected, playheadRef, onSelect, onProjectChange, onSeek, onZoom }: {
  project: TimelineProject;
  pxPerSec: number;
  selectedClipId?: string;
  bgmSelected?: boolean;
  playheadRef: RefObject<HTMLDivElement | null>;
  onSelect: (selection: TimelineSelection) => void;
  onProjectChange: Dispatch<SetStateAction<TimelineProject>>;
  onSeek: (t: number) => void;
  onZoom: (pxPerSec: number) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pxRef = useRef(pxPerSec);
  pxRef.current = pxPerSec;

  const durations = useMemo(() => project.clips.map(clipDuration), [project.clips]);
  const starts = useMemo(() => clipStarts(project.clips), [project.clips]);
  const duration = starts.length ? starts[starts.length - 1] + durations[durations.length - 1] : 0;

  // 纵向滚轮缩放（React onWheel 是 passive，preventDefault 需原生监听）
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      const next = Math.max(20, Math.min(200, pxRef.current * (e.deltaY > 0 ? 0.9 : 1.1)));
      const rect = scroller.getBoundingClientRect();
      const viewX = e.clientX - rect.left;
      const anchorTime = (viewX + scroller.scrollLeft) / pxRef.current;
      onZoom(next);
      requestAnimationFrame(() => { scroller.scrollLeft = anchorTime * next - viewX; });
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    return () => scroller.removeEventListener("wheel", onWheel);
  }, [onZoom]);

  // 背景点击 = seek + 取消选中（clip/BGM/菱形各自 stopPropagation）
  const seekFromEvent = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const content = contentRef.current;
    if (!content) return;
    const rect = content.getBoundingClientRect();
    onSeek(Math.max(0, (e.clientX - rect.left) / pxRef.current));
    onSelect(null);
  }, [onSeek, onSelect]);

  const handleReorder = useCallback((from: number, to: number) => {
    onProjectChange((prev) => reorderClip(prev, from, to));
  }, [onProjectChange]);
  const handleTrim = useCallback((id: string, patch: { inPoint?: number; outPoint?: number }, maxSource?: number) => {
    onProjectChange((prev) => trimClip(prev, id, patch, maxSource));
  }, [onProjectChange]);
  const handleSelectClip = useCallback((id: string) => onSelect({ kind: "clip", id }), [onSelect]);

  const step = RULER_STEPS.find((value) => value * pxPerSec >= 56) ?? 600;
  const ticks: number[] = [];
  for (let t = 0; t <= duration; t += step) ticks.push(t);

  return (
    <div ref={scrollerRef} className="shrink-0 overflow-x-auto overflow-y-hidden border-t border-line-soft bg-surface-deep/30" data-timeline-canvas>
      <div
        ref={contentRef}
        className="relative flex min-w-full flex-col"
        style={{ width: duration * pxPerSec + 120 }}
        onPointerDown={seekFromEvent}
      >
        {/* 刻度尺 */}
        <div className="relative h-5 shrink-0 border-b border-line-soft" data-timeline-ruler>
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute top-0 h-full border-l border-line-soft pl-1 text-[9px] tabular-nums text-ink-floor"
              style={{ left: t * pxPerSec }}
            >
              {formatTimecode(t)}
            </span>
          ))}
        </div>

        {/* 单视频轨：clip 块磁序排布，dissolve 与下一镜负边距重叠 */}
        <div className="relative flex items-stretch gap-0 p-1" style={{ height: LANE_HEIGHT + 8 }} data-timeline-lane>
          {project.clips.length === 0 ? (
            <div className="flex h-full flex-1 items-center justify-center rounded-md border border-dashed border-line-strong text-[11px] text-ink-floor" data-timeline-empty>
              无片段
            </div>
          ) : project.clips.map((clip, i) => {
            const prev = project.clips[i - 1];
            const overlap = prev?.transitionOut === "dissolve" ? prev.transitionMs / 1000 : 0;
            return (
              <TimelineClipBlock
                key={clip.id}
                clip={clip}
                index={i}
                pxPerSec={pxPerSec}
                selected={selectedClipId === clip.id}
                marginLeft={-overlap * pxPerSec}
                durations={durations}
                onSelect={handleSelectClip}
                onReorder={handleReorder}
                onTrim={handleTrim}
              />
            );
          })}
        </div>

        {/* BGM 窄轨（波形占位色块；无解码管线，导出消费 assetId/音量） */}
        <div
          className="relative mx-1 mb-1 h-7 shrink-0 rounded-md border border-line-soft bg-surface-input/30"
          data-timeline-bgm-lane
          onPointerDown={(e) => { e.stopPropagation(); onSelect({ kind: "bgm" }); }}
        >
          {project.bgm ? (
            <div
              className={`absolute inset-y-0 left-0 flex items-center gap-1.5 overflow-hidden rounded-md px-2 ${bgmSelected ? "ring-1 ring-accent-info/60" : ""}`}
              style={{
                width: Math.max(24, (duration - project.bgm.offsetMs / 1000) * pxPerSec),
                marginLeft: (project.bgm.offsetMs / 1000) * pxPerSec,
                background: "linear-gradient(90deg, rgba(56,189,248,0.22), rgba(56,189,248,0.06))",
              }}
            >
              <Music className="size-3 shrink-0 text-accent-info" aria-hidden />
              <span className="shrink-0 text-[10px] text-accent-info/90">BGM{project.bgm.loop ? " · 循环" : ""}</span>
              <span
                className="ml-auto h-3 w-14 shrink-0 rounded-sm"
                style={{ background: "repeating-linear-gradient(90deg, rgba(125,211,252,0.45) 0 2px, transparent 2px 5px)" }}
                aria-hidden
              />
            </div>
          ) : (
            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-ink-floor">BGM 轨（工具条选择）</span>
          )}
        </div>

        {/* 转场菱形：叠放在 clip 交界（重叠窗中点），点击开设置 */}
        {project.clips.slice(0, -1).map((clip, i) => {
          const next = project.clips[i + 1];
          const overlap = clip.transitionOut === "dissolve" ? clip.transitionMs / 1000 : 0;
          const x = (starts[i + 1] + Math.min(overlap, clipDuration(next)) / 2) * pxPerSec;
          const dissolve = clip.transitionOut === "dissolve";
          return (
            <Popover key={`tr-${clip.id}`}>
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    aria-label={`第 ${i + 1} 到 ${i + 2} 段转场`}
                    data-timeline-transition={i}
                    className={`absolute z-20 size-3 rotate-45 rounded-[2px] border ${
                      dissolve ? "border-accent-info/70 bg-accent-info/80" : "border-line-strong bg-surface-input hover:bg-surface-node"
                    }`}
                    style={{ left: x - 6, top: RULER_HEIGHT + 4 + LANE_HEIGHT / 2 - 6 }}
                    onPointerDown={(e) => e.stopPropagation()}
                  />
                }
              />
              <PopoverContent className="w-52" align="start">
                <div className="flex flex-col gap-2">
                  <p className="text-[11px] font-bold text-ink">第 {i + 1} → {i + 2} 段转场</p>
                  <div className="flex gap-1.5">
                    <Button
                      type="button" size="sm" variant={dissolve ? "ghost" : "secondary"} className="flex-1 text-xs"
                      onClick={() => onProjectChange((prev) => updateClip(prev, clip.id, { transitionOut: "cut" }))}
                    >
                      硬切
                    </Button>
                    <Button
                      type="button" size="sm" variant={dissolve ? "secondary" : "ghost"} className="flex-1 text-xs"
                      onClick={() => onProjectChange((prev) => updateClip(prev, clip.id, { transitionOut: "dissolve" }))}
                    >
                      叠化
                    </Button>
                  </div>
                  {dissolve ? (
                    <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
                      时长 <span className="tabular-nums text-ink">{clip.transitionMs}ms</span>
                      <input
                        type="range" min={MIN_TRANSITION_MS} max={MAX_TRANSITION_MS} step={50} value={clip.transitionMs}
                        onChange={(e) => onProjectChange((prev) => updateClip(prev, clip.id, { transitionMs: Number(e.target.value) }))}
                        aria-label="叠化时长（毫秒）"
                      />
                    </label>
                  ) : null}
                </div>
              </PopoverContent>
            </Popover>
          );
        })}

        {/* 播放头（预览驱动，直写 transform） */}
        <div ref={playheadRef} data-timeline-playhead className="pointer-events-none absolute inset-y-0 left-0 z-30 w-px bg-accent-info" />
      </div>
    </div>
  );
}

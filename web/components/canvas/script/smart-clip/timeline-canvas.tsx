"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { MutableRefObject, PointerEvent as ReactPointerEvent, RefObject } from "react";
import { ListPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { formatTimecode } from "../film-tab";
import { TimelineClipBlock } from "./timeline-clip-block";
import { useTimelineGesture } from "./use-timeline-gesture";
import { TimelineTrackHeader, TRACK_HEADER_WIDTH } from "./timeline-track-header";
import { TimelineTransitionMark } from "./timeline-transition-mark";
import { addCaptionAt, importSrtCaptions, serializeCaptionTrackSrt } from "./timeline-caption-actions";
import {
  clipEnd, timelineDuration, TRACK_KIND_LABELS,
  type TimelineProject, type TimelineSelection, type TimelineTrack, type TrackKind,
} from "./timeline-model";
import { addTrack, removeTrack, setTrackFlag, updateClip } from "./timeline-ops";

/** 刻度尺步长候选（秒）：取首个像素间距 ≥56px 的档位，随 zoom 自适应。 */
const RULER_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
/** 各 kind 轨默认高（轨道高度可拖拽调整，session 态在编辑器）。 */
export const TRACK_DEFAULT_HEIGHT: Record<TrackKind, number> = { video: 96, audio: 52, caption: 34 };
const TRACK_MIN_HEIGHT = 32;
const TRACK_MAX_HEIGHT = 180;

type Commit = (mutate: (project: TimelineProject) => TimelineProject, tag?: string) => void;

/**
 * 时间轨道画布 v2：刻度尺（点按/拖动 scrub）+ 多轨 lane（video/audio/caption）+
 * 转场菱形 + 播放头线（rAF 直写 transform）。clip 拖动手势在 use-timeline-gesture。
 */
export function TimelineCanvas({ project, pxPerSec, selection, readOnly, playheadRef, playheadTRef, trackHeights, onSelect, onCommit, onSeek, onZoom, onTrackResize, onDropAsset }: {
  project: TimelineProject;
  pxPerSec: number;
  selection: TimelineSelection;
  readOnly?: boolean;
  playheadRef: RefObject<HTMLDivElement | null>;
  /** 播放头当前时间（吸附候选用；由预览 rAF 直写） */
  playheadTRef: MutableRefObject<number>;
  trackHeights: Record<string, number>;
  onSelect: (selection: TimelineSelection) => void;
  onCommit: Commit;
  onSeek: (t: number) => void;
  onZoom: (pxPerSec: number) => void;
  onTrackResize: (trackId: string, height: number) => void;
  /** 资产拖入轨道（lane 坐标 → assetId/轨/时间） */
  onDropAsset?: (assetId: string, at: { trackId: string; start: number }) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pxRef = useRef(pxPerSec);
  pxRef.current = pxPerSec;
  const { startClipGesture, guideRef } = useTimelineGesture({ project, selection, readOnly, contentRef, playheadTRef, pxRef, onSelect, onCommit });

  const duration = useMemo(() => timelineDuration(project), [project]);
  const selectedIds = useMemo(() => new Set(selection?.ids ?? []), [selection]);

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
      const anchorTime = (viewX + scroller.scrollLeft - TRACK_HEADER_WIDTH) / pxRef.current;
      onZoom(next);
      requestAnimationFrame(() => { scroller.scrollLeft = anchorTime * next + TRACK_HEADER_WIDTH - viewX; });
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    return () => scroller.removeEventListener("wheel", onWheel);
  }, [onZoom]);

  /** 刻度尺按下 = seek + 拖动 scrub（窗口级跟踪）。 */
  const startScrub = (e: ReactPointerEvent<HTMLDivElement>) => {
    const content = contentRef.current;
    if (!content) return;
    const rect = content.getBoundingClientRect();
    const seekAt = (clientX: number) => onSeek(Math.max(0, (clientX - rect.left - TRACK_HEADER_WIDTH) / pxRef.current));
    seekAt(e.clientX);
    onSelect(null);
    const onMove = (move: PointerEvent) => seekAt(move.clientX);
    const off = () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", off); window.removeEventListener("pointercancel", off); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", off);
    window.addEventListener("pointercancel", off);
  };

  /** lane 空白点击 = seek + 取消选中（clip/轨头/菱形各自 stopPropagation）。 */
  const seekFromEvent = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("[data-timeline-clip],[data-track-header],[data-timeline-transition]")) return;
    const content = contentRef.current;
    if (!content) return;
    const x = e.clientX - content.getBoundingClientRect().left;
    if (x < TRACK_HEADER_WIDTH) return; // 轨头列不 seek
    onSeek(Math.max(0, (x - TRACK_HEADER_WIDTH) / pxRef.current));
    onSelect(null);
  }, [onSeek, onSelect]);

  /** 轨高手柄：拖中行内直写行高，up 提交到编辑器会话态。 */
  const startTrackResize = useCallback((track: TimelineTrack, base: number) => (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const rowEl = (e.target as HTMLElement).closest<HTMLElement>("[data-timeline-track]");
    const startY = e.clientY;
    const onMove = (move: PointerEvent) => {
      if (rowEl) rowEl.style.height = `${Math.max(TRACK_MIN_HEIGHT, Math.min(TRACK_MAX_HEIGHT, base + move.clientY - startY))}px`;
    };
    const onDone = (up: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onDone);
      window.removeEventListener("pointercancel", onDone);
      onTrackResize(track.id, Math.max(TRACK_MIN_HEIGHT, Math.min(TRACK_MAX_HEIGHT, base + up.clientY - startY)));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onDone);
    window.addEventListener("pointercancel", onDone);
  }, [onTrackResize]);

  /** 落点 kind 过滤：dragover 阶段用 dataTransfer.types 里的 kind 标记判光标（drop 时模型仍兜底校验）。 */
  const laneAccepts = (e: React.DragEvent<HTMLDivElement>, kind: TrackKind) => {
    if (!e.dataTransfer.types.includes("application/x-zhiying-asset")) return false;
    const marker = e.dataTransfer.types.find((t) => t.startsWith("application/x-zhiying-kind-"));
    if (!marker) return kind !== "caption"; // 无标记来源：放行，落点再按 kind 拒绝
    const assetKind = marker.slice("application/x-zhiying-kind-".length);
    return kind === "video" ? assetKind !== "audio" : kind === "audio" ? assetKind === "audio" : false;
  };

  const laneDrop = (track: TimelineTrack) => (e: React.DragEvent<HTMLDivElement>) => {
    const assetId = e.dataTransfer.getData("application/x-zhiying-asset");
    if (!assetId || !onDropAsset || track.locked || readOnly) return;
    e.preventDefault();
    e.stopPropagation();
    const lane = e.currentTarget.getBoundingClientRect();
    onDropAsset(assetId, { trackId: track.id, start: Math.max(0, (e.clientX - lane.left) / pxRef.current) });
  };

  const step = RULER_STEPS.find((value) => value * pxPerSec >= 56) ?? 600;
  const ticks: number[] = [];
  for (let t = 0; t <= duration; t += step) ticks.push(t);
  const contentWidth = duration * pxPerSec + TRACK_HEADER_WIDTH + 160;

  return (
    <div ref={scrollerRef} className="min-h-0 flex-1 overflow-auto bg-surface-deep/30" data-timeline-canvas>
      <div ref={contentRef} className="relative min-w-full" style={{ width: contentWidth }} onPointerDown={seekFromEvent}>
        {/* 刻度尺（sticky 顶 + 轨头宽 sticky 左角） */}
        <div className="sticky top-0 z-30 flex h-5 border-b border-line-soft bg-surface-deep/95" data-timeline-ruler onPointerDown={startScrub}>
          <div className="sticky left-0 z-10 shrink-0 border-r border-line-soft bg-surface-deep" style={{ width: TRACK_HEADER_WIDTH }} />
          <div className="relative flex-1">
            {ticks.map((t) => (
              <span key={t} className="absolute top-0 h-full border-l border-line-soft pl-1 text-[11px] tabular-nums text-ink-floor" style={{ left: t * pxPerSec }}>
                {formatTimecode(t)}
              </span>
            ))}
          </div>
        </div>

        {/* 轨道区：行 = sticky 左轨头 + 自由定位 lane；行底 = 高度手柄 */}
        {project.tracks.map((track) => {
          const height = trackHeights[track.id] ?? TRACK_DEFAULT_HEIGHT[track.kind];
          return (
            <div key={track.id} className="relative flex border-b border-line-soft/60" style={{ height }} data-timeline-track={track.id} data-track-kind={track.kind}>
              <TimelineTrackHeader
                track={track}
                height={height}
                readOnly={readOnly}
                hasCaptions={track.kind === "caption" && track.clips.length > 0}
                onFlag={(patch) => onCommit((p) => setTrackFlag(p, track.id, patch), `flag:${track.id}`)}
                onResizeStart={(e, base) => startTrackResize(track, base)(e)}
                onRemove={() => { onSelect(null); onCommit((p) => removeTrack(p, track.id)); }}
                onAddCaption={track.kind === "caption" ? () => addCaptionAt(onCommit, onSelect, playheadTRef.current, track.id) : undefined}
                onImportSrt={track.kind === "caption" ? (srtText) => {
                  const count = importSrtCaptions(onCommit, onSelect, srtText, track.id);
                  toast.add({ title: count > 0 ? `已导入 ${count} 条字幕到「${track.name}」` : "未识别到有效的 SRT 字幕段" });
                } : undefined}
                onExportSrt={track.kind === "caption" ? () => {
                  const srt = serializeCaptionTrackSrt(project, track.id);
                  if (!srt) { toast.add({ title: "当前字幕轨暂无可导出的字幕" }); return; }
                  const url = URL.createObjectURL(new Blob([srt], { type: "text/plain;charset=utf-8" }));
                  const anchor = document.createElement("a");
                  anchor.href = url;
                  anchor.download = `${track.name.replace(/[\\/:*?"<>|]+/gu, "-") || "subtitles"}.srt`;
                  anchor.click();
                  URL.revokeObjectURL(url);
                  toast.add({ title: `已导出「${track.name}」.srt 字幕` });
                } : undefined}
              />
              <div
                className={`relative flex-1 ${track.hidden ? "opacity-45" : ""}`}
                data-timeline-lane={track.id}
                data-track-kind={track.kind}
                data-locked={track.locked ? "1" : "0"}
                onDragOver={(e) => { if (onDropAsset && !track.locked && !readOnly && laneAccepts(e, track.kind)) e.preventDefault(); }}
                onDrop={laneDrop(track)}
              >
                {track.clips.length === 0 ? (
                  <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-ink-floor" data-timeline-empty={track.id}>
                    {track.kind === "video" ? "拖入资产或等待故事板初始化" : track.kind === "caption" ? "字幕轨（空）· 轨头 ⋯ 可加字幕" : `${TRACK_KIND_LABELS[track.kind]}（空）`}
                  </span>
                ) : track.clips.map((clip) => (
                  <TimelineClipBlock
                    key={clip.id}
                    clip={clip}
                    trackKind={track.kind}
                    pxPerSec={pxPerSec}
                    selected={selectedIds.has(clip.id)}
                    readOnly={readOnly || track.locked}
                    onGestureStart={startClipGesture}
                  />
                ))}
                {/* 转场菱形：相邻（贴边/重叠）clip 对的重叠中点 */}
                {track.kind === "video" ? track.clips.slice(0, -1).map((clip, i) => {
                  const next = track.clips[i + 1];
                  if (next.start > clipEnd(clip) + 1e-6) return null;
                  const x = ((clipEnd(clip) + next.start) / 2 - (clip.transitionOut === "dissolve" ? clip.transitionMs / 2000 : 0)) * pxPerSec;
                  return (
                    <TimelineTransitionMark
                      key={`tr-${clip.id}`}
                      clip={clip}
                      next={next}
                      x={x}
                      pxPerSec={pxPerSec}
                      readOnly={readOnly}
                      onSet={(patch, tag) => onCommit((p) => updateClip(p, clip.id, patch), tag)}
                    />
                  );
                }) : null}
              </div>
            </div>
          );
        })}

        {/* 加轨行：sticky 轨头列内的「+轨道」入口（与轨头同宽对齐，模型 addTrack 落同类末位） */}
        {!readOnly ? (
          <div className="relative flex h-7 items-center" data-timeline-add-track>
            <div className="sticky left-0 z-20 flex h-full shrink-0 items-center border-r border-line-soft bg-surface-panel/95 px-1.5" style={{ width: TRACK_HEADER_WIDTH }}>
              <Popover>
                <PopoverTrigger
                  render={<Button type="button" variant="ghost" size="sm" className="h-5 gap-1 px-1 text-[11px] text-ink-muted" aria-label="添加轨道" />}
                >
                  <ListPlus className="size-3" /> 加轨道
                </PopoverTrigger>
                <PopoverContent className="w-36 gap-1 p-1.5" align="start">
                  <p className="px-1 pb-0.5 text-[11px] font-bold text-ink-floor">添加轨道</p>
                  {(["video", "audio", "caption"] as const).map((kind) => (
                    <Button
                      key={kind} type="button" variant="ghost" size="sm"
                      className="h-6 w-full justify-start text-[11px]"
                      data-track-add={kind}
                      onClick={() => onCommit((p) => addTrack(p, kind))}
                    >
                      {TRACK_KIND_LABELS[kind]}
                    </Button>
                  ))}
                </PopoverContent>
              </Popover>
            </div>
          </div>
        ) : null}

        {/* 吸附参考线（手势直写 transform/display） */}
        <div ref={guideRef} className="pointer-events-none absolute bottom-0 left-0 top-5 z-40 w-px bg-accent-warning" style={{ marginLeft: TRACK_HEADER_WIDTH, display: "none" }} data-timeline-guide />
        {/* 播放头（预览驱动，直写 transform） */}
        <div ref={playheadRef} data-timeline-playhead className="pointer-events-none absolute bottom-0 left-0 top-0 z-30 w-px bg-accent-info" style={{ marginLeft: TRACK_HEADER_WIDTH }} />
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, StepBack, StepForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatTimecode } from "../film-tab";
import { clipStarts, timelineDuration, visibleAt, type TimelineProject } from "./timeline-model";

/** 逐帧步进步长（30fps）。 */
const FRAME_STEP = 1 / 30;
/** 播放中允许的播放头/画面漂移（秒），超过才强制 seek。 */
const DRIFT_RESYNC = 0.3;

/**
 * 时间线驱动预览：playhead 时间 → 定位当前 clip + clip 内偏移 → 对应 video seek/播放；
 * dissolve 重叠窗内双 video 按 visibleAt 交叉透明度。只实例化当前 ±1 clip 的 video
 * 元素（内存约束）。播放全程 rAF 直写 DOM（opacity/时间码/轨道播放头），不逐帧渲染 React。
 * 时长为墙钟推导：估算 out 超过源长时末尾定格末帧（合成端以后端探测为准）。
 */
export function PreviewPlayer({ project, seekSignal, onPlayheadMove }: {
  project: TimelineProject;
  /** 外部 seek（轨道点击）：t + 递增 nonce */
  seekSignal: { t: number; nonce: number };
  onPlayheadMove?: (t: number) => void;
}) {
  const duration = timelineDuration(project);
  const starts = useMemo(() => clipStarts(project.clips), [project.clips]);
  const [playing, setPlaying] = useState(false);
  const [curIndex, setCurIndex] = useState(0);

  const playingRef = useRef(false);
  const tRef = useRef(0);
  const curRef = useRef(0);
  const rafRef = useRef(0);
  const lastTsRef = useRef(0);
  const videosRef = useRef(new Map<number, HTMLVideoElement>());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const projectRef = useRef(project);
  projectRef.current = project;
  const startsRef = useRef(starts);
  startsRef.current = starts;
  const moveRef = useRef(onPlayheadMove);
  moveRef.current = onPlayheadMove;

  /** 把 playhead 时间作用到窗口内 video/audio/播放头/时间码（DOM 直写）。 */
  const apply = useCallback((time: number) => {
    const proj = projectRef.current;
    const total = timelineDuration(proj);
    const t = Math.min(Math.max(time, 0), Math.max(0, total - 0.001));
    tRef.current = t;
    const vis = visibleAt(proj.clips, t);
    const cur = vis.length ? vis[vis.length - 1].index : 0;
    if (cur !== curRef.current) {
      curRef.current = cur;
      setCurIndex(cur); // 窗口滚动后由 effect 再 apply 一次初始化新 video
    }
    for (const [index, video] of videosRef.current) {
      const info = vis.find((item) => item.index === index);
      if (!info || info.opacity <= 0.001) {
        video.style.opacity = "0";
        if (!video.paused) video.pause();
        continue;
      }
      video.style.opacity = String(info.opacity);
      const target = proj.clips[index].inPoint + (t - startsRef.current[index]);
      // 播放中容忍小漂移（避免反复 seek 卡顿），暂停/步进时精确落帧
      if (!playingRef.current || Math.abs(video.currentTime - target) > DRIFT_RESYNC) {
        video.currentTime = Math.max(0, target);
      }
      if (playingRef.current && video.paused) void video.play().catch(() => undefined);
      if (!playingRef.current && !video.paused) video.pause();
    }
    const audio = audioRef.current;
    if (audio) {
      if (playingRef.current && audio.paused) void audio.play().catch(() => undefined);
      if (!playingRef.current && !audio.paused) audio.pause();
    }
    moveRef.current?.(t);
    if (labelRef.current) labelRef.current.textContent = formatTimecode(t);
    if (titleRef.current) {
      const clip = proj.clips[cur];
      titleRef.current.textContent = clip ? `#${cur + 1} ${clip.title}` : "";
    }
  }, []);

  const loop = useCallback((now: number) => {
    if (!playingRef.current) return;
    const total = timelineDuration(projectRef.current);
    const next = tRef.current + (now - lastTsRef.current) / 1000;
    lastTsRef.current = now;
    if (next >= total) {
      playingRef.current = false;
      setPlaying(false);
      apply(total);
      return;
    }
    apply(next);
    rafRef.current = requestAnimationFrame(loop);
  }, [apply]);

  const setPlayingState = useCallback((value: boolean) => {
    playingRef.current = value;
    setPlaying(value);
    cancelAnimationFrame(rafRef.current);
    if (value) {
      lastTsRef.current = performance.now();
      rafRef.current = requestAnimationFrame(loop);
    } else {
      apply(tRef.current);
    }
  }, [apply, loop]);

  // 外部 seek（轨道点击/拖播放头）
  useEffect(() => { apply(seekSignal.t); }, [seekSignal, apply]);
  // project 变更（trim/重排/删除）后重定位窗口
  useEffect(() => { apply(tRef.current); }, [project, apply]);
  // 窗口滚动 remount video 后初始化样式与位置
  useEffect(() => { apply(tRef.current); }, [curIndex, apply]);
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const stepFrame = (delta: number) => {
    setPlayingState(false);
    apply(tRef.current + delta);
  };

  // 仅当前 ±1 clip 实例化 video；窗口外显示黑底/标题层
  const windowIndices = [curIndex - 1, curIndex, curIndex + 1].filter((i) => i >= 0 && i < project.clips.length);

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-timeline-preview>
      <div
        className="flex min-h-0 flex-1 cursor-pointer items-center justify-center overflow-hidden bg-black p-1"
        onClick={() => setPlayingState(!playingRef.current)}
        aria-label="点击播放或暂停"
      >
        <div
          className="relative max-h-full max-w-full overflow-hidden"
          style={{ aspectRatio: project.aspectRatio.replace(":", " / ") }}
          data-timeline-stage
        >
          {windowIndices.map((i) => (
            <video
              key={`${i}-${project.clips[i].id}`}
              data-timeline-pv={i}
              ref={(element) => { if (element) videosRef.current.set(i, element); else videosRef.current.delete(i); }}
              src={project.clips[i].srcUrl}
              playsInline
              className="absolute inset-0 size-full bg-black object-contain"
              style={{ opacity: 0 }}
            />
          ))}
          <div ref={titleRef} className="pointer-events-none absolute left-2 top-1.5 max-w-[80%] truncate text-xs text-white/70" />
        </div>
      </div>
      <div className="flex items-center justify-center gap-2 border-t border-line-soft px-2 py-1.5">
        <Button type="button" variant="ghost" size="sm" className="size-7 p-0" onClick={() => stepFrame(-FRAME_STEP)} aria-label="上一帧">
          <StepBack className="size-4" />
        </Button>
        <Button type="button" variant="ghost" size="sm" className="size-7 p-0" onClick={() => setPlayingState(!playingRef.current)} aria-label={playing ? "暂停" : "播放"}>
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </Button>
        <Button type="button" variant="ghost" size="sm" className="size-7 p-0" onClick={() => stepFrame(FRAME_STEP)} aria-label="下一帧">
          <StepForward className="size-4" />
        </Button>
        <span className="ml-1 text-xs tabular-nums text-ink-muted">
          <span ref={labelRef} data-timeline-timecode>00:00</span> / {formatTimecode(duration)}
        </span>
      </div>
      {project.bgm?.srcUrl ? (
        <audio
          ref={(element) => {
            audioRef.current = element;
            if (element) element.volume = project.bgm?.volume ?? 1;
          }}
          src={project.bgm.srcUrl}
          loop={project.bgm.loop}
          preload="auto"
          data-timeline-bgm-audio
        />
      ) : null}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { Pause, Play, StepBack, StepForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatTimecode } from "../film-tab";
import {
  captionAt, clipEnd, timelineDuration, videoStackAt,
  type TimelineProject, type TimelineTrack, type TrackClip,
} from "./timeline-model";
import { DeliveryAudio, DeliveryImage, DeliveryVideo } from "@/components/canvas/asset-delivery-media";

/** 逐帧步进步长（30fps）。 */
const FRAME_STEP = 1 / 30;
/** 播放中允许的播放头/画面漂移（秒），超过才强制 seek。 */
const DRIFT_RESYNC = 0.3;
/** 每轨实例化的 clip 窗口半径（内存约束：只 mount 当前 ±1）。 */
const WINDOW_RADIUS = 1;

export type PreviewControls = {
  toggle: () => void;
  step: (deltaSeconds: number) => void;
  seekTo: (t: number) => void;
  playing: () => boolean;
};

/** 预览元素键：`${trackId}:${clipIndex}`（窗口内每轨至多 3 个）。 */
const elKey = (trackId: string, index: number) => `${trackId}:${index}`;

/**
 * 时间线驱动预览 v2（多轨合成）：
 * - 视频画面 = videoStackAt：按轨序自下而上叠放，每轨取 visibleAt 的 clip+透明度
 *   （dissolve 重叠窗交叉透明度；hidden 轨不出栈；静帧 mediaType=image 走 img 元素）。
 * - 音频 = 所有 audio 轨 clip 各一个 <audio>，audioClipsAt 命中即播（轨静音/clip.volume 生效）。
 * - 字幕 = captionAt 命中 clip.text 叠加在画面底部（占位渲染，E2 接真实转写）。
 * - 播放全程 rAF 直写 DOM（opacity/currentTime/时间码/字幕），不逐帧渲染 React；
 *   只实例化每轨当前 ±WINDOW_RADIUS 的 video/img 元素。
 * - 时长为墙钟推导：估算 out 超过源长时末尾定格末帧（合成端以后端探测为准）。
 */
export function PreviewPlayer({ project, seekSignal, controlsRef, onPlayheadMove }: {
  project: TimelineProject;
  /** 外部 seek（轨道点击/播放头拖）：t + 递增 nonce */
  seekSignal: { t: number; nonce: number };
  /** 键盘快捷键借道：编辑器持有 transport 句柄 */
  controlsRef?: MutableRefObject<PreviewControls | null>;
  onPlayheadMove?: (t: number) => void;
}) {
  const duration = timelineDuration(project);
  const videoTracks = useMemo(() => project.tracks.filter((track) => track.kind === "video" && !track.hidden), [project]);
  const audioClips = useMemo(() => {
    const out: { track: TimelineTrack; clip: TrackClip }[] = [];
    for (const track of project.tracks) {
      if (track.kind !== "audio") continue;
      for (const clip of track.clips) if (clip.srcUrl) out.push({ track, clip });
    }
    return out;
  }, [project]);
  const [playing, setPlaying] = useState(false);
  /** 窗口键：每轨当前可见 clip index 的联合（变 → remount 窗口元素）。 */
  const [windowKey, setWindowKey] = useState("");

  const playingRef = useRef(false);
  const tRef = useRef(0);
  const rafRef = useRef(0);
  const lastTsRef = useRef(0);
  // 窗口内媒体元素表：video 与 img（静帧 clip）共用——img 只参与 opacity 显影，
  // currentTime/play/muted 等视频专属操作走 instanceof 守卫（此前 img 不注册，
  // opacity 永停 0 → 图片片段预览全黑）。
  const videosRef = useRef(new Map<string, HTMLVideoElement | HTMLImageElement>());
  const audioElsRef = useRef(new Map<string, HTMLAudioElement>());
  const captionRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const projectRef = useRef(project);
  projectRef.current = project;
  const moveRef = useRef(onPlayheadMove);
  moveRef.current = onPlayheadMove;

  /** 把 playhead 时间作用到窗口内 video/audio/字幕/时间码（DOM 直写）。 */
  const apply = useCallback((time: number) => {
    const proj = projectRef.current;
    const total = timelineDuration(proj);
    const t = Math.min(Math.max(time, 0), Math.max(0, total - 0.001));
    tRef.current = t;
    // 画面栈：trackId:index → opacity；同时算窗口键（每轨取栈顶 clip）
    const stack = videoStackAt(proj, t);
    const opacityOf = new Map<string, number>();
    const topOf = new Map<string, { clip: TrackClip; index: number }>();
    let key = "";
    for (const item of stack) {
      const index = item.track.clips.indexOf(item.clip);
      opacityOf.set(elKey(item.track.id, index), item.opacity);
      topOf.set(item.track.id, { clip: item.clip, index });
    }
    for (const track of proj.tracks) {
      if (track.kind !== "video" || track.hidden) continue;
      const hit = topOf.get(track.id);
      const fallback = track.clips.findIndex((clip) => clipEnd(clip) > t);
      key += `${track.id}:${hit ? hit.index : Math.max(0, fallback)};`;
    }
    setWindowKey((prev) => (prev === key ? prev : key)); // 窗口滚动后由 effect 再 apply 一次初始化新元素
    for (const [k, video] of videosRef.current) {
      const opacity = opacityOf.get(k) ?? 0;
      video.style.opacity = String(opacity);
      if (!(video instanceof HTMLVideoElement)) continue; // img 静帧只需显影
      const sep = k.lastIndexOf(":");
      const clip = proj.tracks.find((track) => track.id === k.slice(0, sep))?.clips[Number(k.slice(sep + 1))];
      const muted = proj.tracks.find((track) => track.id === k.slice(0, sep))?.muted ?? false;
      if (opacity <= 0.001 || !clip) {
        if (!video.paused) video.pause();
        continue;
      }
      video.muted = muted;
      const target = clip.inPoint + (t - clip.start);
      // 播放中容忍小漂移（避免反复 seek 卡顿），暂停/步进时精确落帧
      if (!playingRef.current || Math.abs(video.currentTime - target) > DRIFT_RESYNC) video.currentTime = Math.max(0, target);
      if (playingRef.current && video.paused) void video.play().catch(() => undefined);
      if (!playingRef.current && !video.paused) video.pause();
    }
    for (const [clipId, audio] of audioElsRef.current) {
      const entry = proj.tracks.flatMap((track) => (track.kind === "audio" ? track.clips.map((clip) => ({ track, clip })) : [])).find((item) => item.clip.id === clipId);
      const active = entry && !entry.track.muted && t >= entry.clip.start && t < clipEnd(entry.clip);
      if (!entry || !active) {
        if (!audio.paused) audio.pause();
        continue;
      }
      audio.volume = Math.max(0, Math.min(1, entry.clip.volume ?? 1));
      const target = entry.clip.inPoint + (t - entry.clip.start);
      if (!playingRef.current || Math.abs(audio.currentTime - target) > DRIFT_RESYNC) audio.currentTime = Math.max(0, target);
      if (playingRef.current && audio.paused) void audio.play().catch(() => undefined);
      if (!playingRef.current && !audio.paused) audio.pause();
    }
    const caption = captionAt(proj, t);
    if (captionRef.current) {
      captionRef.current.textContent = caption?.text ?? "";
      captionRef.current.style.display = caption?.text ? "block" : "none";
    }
    moveRef.current?.(t);
    if (labelRef.current) labelRef.current.textContent = formatTimecode(t);
    if (titleRef.current) {
      const top = stack.at(-1);
      titleRef.current.textContent = top ? top.clip.title : "";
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

  const stepFrame = useCallback((delta: number) => {
    setPlayingState(false);
    apply(tRef.current + delta);
  }, [apply, setPlayingState]);

  // 键盘 transport 句柄（编辑器 Space/JKL/方向键借道）
  useEffect(() => {
    if (!controlsRef) return;
    controlsRef.current = {
      toggle: () => setPlayingState(!playingRef.current),
      step: stepFrame,
      seekTo: (t: number) => { apply(t); },
      playing: () => playingRef.current,
    };
    return () => { controlsRef.current = null; };
  }, [controlsRef, setPlayingState, stepFrame, apply]);

  // 外部 seek（轨道点击/拖播放头）
  useEffect(() => { apply(seekSignal.t); }, [seekSignal, apply]);
  // project 变更（trim/移动/删除）后重定位窗口
  useEffect(() => { apply(tRef.current); }, [project, apply]);
  // 窗口滚动 remount 元素后初始化样式与位置
  useEffect(() => { apply(tRef.current); }, [windowKey, apply]);
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  /** 窗口内要实例化的元素：每轨 cur±WINDOW_RADIUS（cur 由 windowKey 携带，取栈顶或后首个未播完 clip）。 */
  const windowItems = useMemo(() => {
    const curOf = new Map(windowKey.split(";").filter(Boolean).map((part) => {
      const sep = part.lastIndexOf(":");
      return [part.slice(0, sep), Number(part.slice(sep + 1))] as const;
    }));
    const items: { track: TimelineTrack; clip: TrackClip; index: number }[] = [];
    for (const track of videoTracks) {
      const cur = curOf.get(track.id) ?? 0;
      for (let i = Math.max(0, cur - WINDOW_RADIUS); i <= Math.min(track.clips.length - 1, cur + WINDOW_RADIUS); i++) {
        items.push({ track, clip: track.clips[i], index: i });
      }
    }
    return items;
  }, [videoTracks, windowKey]);

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-timeline-preview>
      <div
        className="flex min-h-0 flex-1 cursor-pointer items-center justify-center overflow-hidden bg-black p-1"
        onClick={() => setPlayingState(!playingRef.current)}
        aria-label="点击播放或暂停"
      >
        {/* stage 只含 absolute 子元素：row flex item 下 max-w/h-full 只有上限不撑尺寸 → 塌成 0×0。
            h-full 给确定高度，宽度由 aspect-ratio 反推（过窄时 max-w-full 截断，object-contain 信箱化兜底）。 */}
        <div className="relative h-full max-w-full overflow-hidden" style={{ aspectRatio: project.aspectRatio.replace(":", " / ") }} data-timeline-stage>
          {windowItems.map(({ track, clip, index }) => {
            const mediaType = clip.mediaType ?? "video";
            const common = { "data-timeline-pv": elKey(track.id, index), playsInline: true, className: "absolute inset-0 size-full bg-black object-contain", style: { opacity: 0, zIndex: project.tracks.indexOf(track) + 1 } } as const;
            return mediaType === "image" ? (
              <DeliveryImage
                key={`${track.id}-${clip.id}`}
                {...common}
                ref={(element) => { if (element) videosRef.current.set(elKey(track.id, index), element); else videosRef.current.delete(elKey(track.id, index)); }}
                src={clip.srcUrl}
                assetId={clip.assetId}
                alt={clip.title}
                draggable={false}
              />
            ) : (
              <DeliveryVideo
                key={`${track.id}-${clip.id}`}
                {...common}
                ref={(element) => { if (element) videosRef.current.set(elKey(track.id, index), element); else videosRef.current.delete(elKey(track.id, index)); }}
                src={clip.srcUrl}
                assetId={clip.assetId}
              />
            );
          })}
          <div ref={titleRef} className="pointer-events-none absolute left-2 top-1.5 z-40 max-w-[80%] truncate text-xs text-white/70" />
          <div ref={captionRef} data-timeline-caption className="pointer-events-none absolute inset-x-4 bottom-3 z-40 hidden rounded bg-black/55 px-2 py-1 text-center text-sm text-white" />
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
      {/* 音频轨：每个 clip 一个 <audio>（隐藏元素；轨静音/clip.volume 在 apply 里生效） */}
      {audioClips.map(({ track, clip }) => (
        <DeliveryAudio
          key={clip.id}
          ref={(element) => { if (element) audioElsRef.current.set(clip.id, element); else audioElsRef.current.delete(clip.id); }}
          src={clip.srcUrl}
          assetId={clip.assetId}
          preload="auto"
          data-timeline-audio={clip.id}
          data-track={track.id}
        />
      ))}
    </div>
  );
}

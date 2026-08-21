"use client";

import Image from "next/image";
import { Film, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";

export function resolveImageSrcs(node: WorkflowNode): string[] {
  const fromPreview = (node.preview.assets ?? []).filter(Boolean);
  const c = node.content?.kind === "image" ? node.content : null;
  const fromContent = c
    ? Array.from(new Set([...(c.urls ?? []), c.url, c.base64].filter((u): u is string => Boolean(u))))
    : [];
  return Array.from(new Set([...fromContent, ...fromPreview]));
}

export function resolveVideoSrc(node: WorkflowNode): string | null {
  if (node.content?.kind === "video" && node.content.videoUrl) return node.content.videoUrl;
  return node.preview.assets?.[0] ?? null;
}

export function resolveAudioSrc(node: WorkflowNode): string | null {
  if (node.content?.kind === "audio") {
    if (node.content.audioUrl) return node.content.audioUrl;
    if (node.content.base64) {
      const mime = node.content.format?.includes("/") ? node.content.format : `audio/${node.content.format || "mpeg"}`;
      return node.content.base64.startsWith("data:") ? node.content.base64 : `data:${mime};base64,${node.content.base64}`;
    }
  }
  return node.preview.assets?.[0] ?? null;
}

export function GeneratingOverlay({ progress, blurred = true }: { progress: number | null; blurred?: boolean }) {
  return (
    // 图片有中间帧可模糊；视频/音频无中间内容，纯暗色（LibTV §五.18/§六.23）。
    <div className={`absolute inset-0 z-10 grid place-items-center bg-black/45 ${blurred ? "backdrop-blur-[2px]" : ""}`} data-node-generating>
      <div className="flex flex-col items-center gap-2 px-3 text-center">
        <span className="size-8 animate-spin rounded-full border-2 border-white/20 border-t-white/80" aria-hidden="true" />
        <span className="text-[12px] font-medium text-white/90">生成中{progress != null ? ` ${progress}%` : "…"}</span>
      </div>
    </div>
  );
}

export function ImageContentPreview({ srcs, generating, progress, onMediaDimensions }: { srcs: string[]; generating: boolean; progress: number | null; onMediaDimensions?: (width: number, height: number) => void }) {
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const reportedRef = useRef(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const live = srcs.filter((src) => !failed[src]);
  // 缓存命中的图片在 React 挂载前就 complete，onLoad 永不触发——挂载后补查一次，
  // 否则节点停留在持久化的旧盒子（如被旧逻辑打成的 1:1 方块）不自适应。
  useEffect(() => {
    const el = imgRef.current;
    if (!el || reportedRef.current) return;
    if (el.complete && el.naturalWidth > 0 && el.naturalHeight > 0) {
      reportedRef.current = true;
      onMediaDimensions?.(el.naturalWidth, el.naturalHeight);
    }
  }, [onMediaDimensions]);
  if (!live.length) {
    return (
      <div className="relative grid size-full place-items-center bg-surface-deep px-3 text-center" data-image-content-preview data-media-broken>
        <p className="text-[12px] leading-5 text-ink-floor">预览失效，请重新上传图片</p>
        {generating ? <GeneratingOverlay progress={progress} /> : null}
      </div>
    );
  }
  if (live.length === 1) {
    return (
      <div className="relative size-full overflow-hidden bg-surface-deep" data-image-content-preview>
        <Image
          ref={imgRef}
          src={live[0]}
          alt=""
          fill
          sizes="350px"
          unoptimized
          className="object-cover"
          draggable={false}
          onError={() => setFailed((m) => ({ ...m, [live[0]]: true }))}
          onLoad={(event) => {
            // 节点按图片真实宽高比适配（width 350 基准），避免 object-cover 裁切构图。
            if (reportedRef.current) return;
            const el = event.currentTarget;
            if (el.naturalWidth > 0 && el.naturalHeight > 0) {
              reportedRef.current = true;
              onMediaDimensions?.(el.naturalWidth, el.naturalHeight);
            }
          }}
        />
        {generating ? <GeneratingOverlay progress={progress} /> : null}
      </div>
    );
  }
  return (
    <div className="relative grid size-full grid-cols-2 gap-0.5 overflow-hidden bg-surface-deep p-0.5" data-image-grid-preview>
      {live.slice(0, 4).map((src, index) => (
        <div key={`${index}_${src.slice(0, 24)}`} className="relative min-h-0 min-w-0 overflow-hidden rounded-[4px] bg-[#111]">
          <Image src={src} alt="" fill sizes="175px" unoptimized className="object-cover" draggable={false} onError={() => setFailed((m) => ({ ...m, [src]: true }))} />
        </div>
      ))}
      {generating ? <GeneratingOverlay progress={progress} /> : null}
    </div>
  );
}

export function VideoContentPreview({ src, poster, generating, progress, onVideoDimensions }: { src: string; poster?: string; generating: boolean; progress: number | null; onVideoDimensions?: (width: number, height: number) => void }) {
  const [broken, setBroken] = useState(false);
  const videoDimsRef = useRef(false);
  useEffect(() => { setBroken(false); videoDimsRef.current = false; }, [src]);
  if (broken) {
    return (
      <div className="relative grid size-full place-items-center bg-surface-deep px-3 text-center" data-video-content-preview data-media-broken>
        <div className="space-y-1">
          <Film className="mx-auto size-8 text-white/15" aria-hidden="true" />
          <p className="text-[12px] leading-5 text-ink-floor">预览失效，请重新上传视频</p>
        </div>
        {generating ? <GeneratingOverlay progress={progress} blurred={false} /> : null}
      </div>
    );
  }
  return (
    <div className="relative size-full overflow-hidden bg-black" data-video-content-preview>
      <video
        src={src}
        poster={poster}
        controls
        playsInline
        preload="metadata"
        className="size-full object-contain"
        onLoadedMetadata={(event) => {
          // 节点按视频真实宽高比定形（与图片 onLoad 同一条 adaptMediaNodeBox 路径）。
          if (videoDimsRef.current) return;
          const el = event.currentTarget;
          if (el.videoWidth > 0 && el.videoHeight > 0) {
            videoDimsRef.current = true;
            onVideoDimensions?.(el.videoWidth, el.videoHeight);
          }
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onError={() => setBroken(true)}
      />
      {generating ? <GeneratingOverlay progress={progress} /> : null}
    </div>
  );
}

export function AudioContentPreview({ src, generating, progress }: { src: string; generating: boolean; progress: number | null }) {
  return (
    <div className="relative size-full overflow-hidden" data-audio-content-preview>
      <AudioPlayerPreview src={src} />
      {generating ? <GeneratingOverlay progress={progress} blurred={false} /> : null}
    </div>
  );
}

function AudioPlayerPreview({ src }: { src: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
  }, [src]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTime = () => setCurrent(el.currentTime || 0);
    const onMeta = () => setDuration(el.duration || 0);
    const onEnd = () => setPlaying(false);
    const onErr = () => setBroken(true);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("ended", onEnd);
    el.addEventListener("error", onErr);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("ended", onEnd);
      el.removeEventListener("error", onErr);
    };
  }, [src]);

  if (broken) {
    return (
      <div className="grid size-full place-items-center bg-surface-deep px-3 text-center" data-media-broken>
        <p className="text-[12px] leading-5 text-ink-floor">预览失效，请重新上传音频</p>
      </div>
    );
  }

  function toggle() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    else { el.pause(); setPlaying(false); }
  }

  const fmt = (s: number) => {
    if (!Number.isFinite(s) || s < 0) return "00:00";
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  };

  // ponytail: decorative bars until real peak decode is needed
  const bars = [0.35, 0.55, 0.8, 0.45, 0.95, 0.6, 0.75, 0.4, 0.9, 0.5, 0.7, 0.38, 0.85, 0.55, 0.65, 0.42, 0.78, 0.5, 0.88, 0.36];

  return (
    <div className="relative flex size-full flex-col justify-end bg-surface-deep p-3" data-audio-player-preview>
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />
      <div className="mb-3 flex h-14 items-end gap-[3px] px-1" aria-hidden="true">
        {bars.map((h, i) => (
          <span key={i} className="min-w-[3px] flex-1 rounded-sm bg-white/25" style={{ height: `${Math.max(18, h * 100)}%`, opacity: duration > 0 && current / duration >= i / bars.length ? 0.95 : 0.35 }} />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/15" aria-label={playing ? "暂停" : "播放"} onClick={(e) => { e.stopPropagation(); toggle(); }} onPointerDown={(e) => e.stopPropagation()}>
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5 translate-x-px" />}
        </button>
        <span className="text-[11px] tabular-nums text-white/70">{fmt(current)} / {fmt(duration)}</span>
      </div>
    </div>
  );
}

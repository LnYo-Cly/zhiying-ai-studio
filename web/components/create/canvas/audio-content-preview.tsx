"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAssetDeliveryPreviewUrl } from "@/components/canvas/use-asset-delivery-preview";

export function AudioContentPreview({ src, projectId, assetId }: { src: string; projectId?: string; assetId?: string }) {
  return (
    <div className="relative size-full overflow-hidden" data-audio-content-preview>
      <AudioPlayerPreview src={src} projectId={projectId} assetId={assetId} />
    </div>
  );
}

function AudioPlayerPreview({ src, projectId, assetId }: { src: string; projectId?: string; assetId?: string }) {
  const delivery = useAssetDeliveryPreviewUrl(projectId, assetId, src);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingPlaybackRef = useRef<{ currentTime: number; playing: boolean } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const currentRef = useRef(current);
  const playingRef = useRef(playing);
  currentRef.current = current;
  playingRef.current = playing;

  useEffect(() => {
    pendingPlaybackRef.current = null;
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
  }, [src, assetId, projectId]);

  // 临近过期的主动续签同样换源：起点捕获进度（error 兜底路径已在 onErr 里先记过，不覆盖）。
  useEffect(() => {
    if (!delivery.refreshing || pendingPlaybackRef.current) return;
    const el = audioRef.current;
    pendingPlaybackRef.current = {
      currentTime: Math.max(el?.currentTime ?? 0, currentRef.current),
      playing: playingRef.current || Boolean(el && !el.paused),
    };
  }, [delivery.refreshing]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTime = () => setCurrent(el.currentTime || 0);
    const onMeta = () => {
      delivery.onLoad();
      setDuration(el.duration || 0);
      const pending = pendingPlaybackRef.current;
      if (!pending) return;
      const resumeAt = Math.min(pending.currentTime, el.duration || pending.currentTime);
      el.currentTime = resumeAt;
      setCurrent(resumeAt);
      if (!pending.playing) pendingPlaybackRef.current = null;
    };
    const onCanPlay = () => {
      const pending = pendingPlaybackRef.current;
      if (!pending?.playing) return;
      pendingPlaybackRef.current = null;
      void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    };
    const onEnd = () => setPlaying(false);
    const onErr = () => {
      pendingPlaybackRef.current = { currentTime: Math.max(el.currentTime || 0, currentRef.current), playing: playingRef.current || !el.paused };
      delivery.onError();
    };
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("canplay", onCanPlay);
    el.addEventListener("ended", onEnd);
    el.addEventListener("error", onErr);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("canplay", onCanPlay);
      el.removeEventListener("ended", onEnd);
      el.removeEventListener("error", onErr);
    };
  }, [delivery.onError, delivery.onLoad, delivery.src]);

  if (delivery.failed) {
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

  const fmt = (s: number) => (!Number.isFinite(s) || s < 0 ? "00:00" : `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`);

  // ponytail: decorative bars until real peak decode is needed
  const bars = [0.35, 0.55, 0.8, 0.45, 0.95, 0.6, 0.75, 0.4, 0.9, 0.5, 0.7, 0.38, 0.85, 0.55, 0.65, 0.42, 0.78, 0.5, 0.88, 0.36];
  // （bars 单行保持）

  return (
    <div className="relative flex size-full flex-col justify-end bg-surface-deep p-3" data-audio-player-preview>
      <audio ref={audioRef} src={delivery.src} preload="metadata" className="hidden" />
      <div className="mb-3 flex h-14 items-end gap-[3px] px-1" aria-hidden="true">
        {bars.map((h, i) => (
          <span key={i} className="min-w-[3px] flex-1 rounded-sm bg-ink/25" style={{ height: `${Math.max(18, h * 100)}%`, opacity: duration > 0 && current / duration >= i / bars.length ? 0.95 : 0.35 }} />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className="grid size-8 shrink-0 place-items-center rounded-full bg-ink/10 text-ink transition hover:bg-ink/15" aria-label={playing ? "暂停" : "播放"} onClick={(e) => { e.stopPropagation(); toggle(); }} onPointerDown={(e) => e.stopPropagation()}>
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5 translate-x-px" />}
        </button>
        {delivery.refreshing ? <span className="text-[11px] text-ink-muted" role="status">正在恢复…</span> : null}
        <span className="text-[11px] tabular-nums text-ink-muted">{fmt(current)} / {fmt(duration)}</span>
      </div>
    </div>
  );
}

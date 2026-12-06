"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAssetDeliveryPreviewUrl } from "@/components/canvas/use-asset-delivery-preview";
import { AudioWaveform } from "./audio-waveform";
import { loadAudioPeaks, readCachedAudioPeaks, waveformCacheKey } from "./audio-waveform-peaks";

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
  // 波形峰值（K10）：解码成功才替换装饰柱；失败/跨域/无 Web Audio 静默留回退。
  const [peaks, setPeaks] = useState<number[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPeaks(null);
    // 缓存键跟着资产走，签名 URL 重签（TTL 300s）不触发重复解码。
    const key = waveformCacheKey(assetId, delivery.src);
    const cached = readCachedAudioPeaks(key);
    if (cached) { setPeaks(cached); return; }
    void loadAudioPeaks(key, delivery.src).then((next) => { if (!cancelled && next) setPeaks(next); });
    return () => { cancelled = true; };
  }, [assetId, delivery.src]);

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
      <div className="grid size-full place-items-center bg-transparent px-3 text-center" data-media-broken>
        <p className="text-xs leading-5 text-ink-floor">预览失效，请重新上传音频</p>
      </div>
    );
  }

  function toggle() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    else { el.pause(); setPlaying(false); }
  }

  function seekWaveform(event: React.MouseEvent<HTMLDivElement>) {
    event.stopPropagation();
    const el = audioRef.current;
    if (!el || !duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    el.currentTime = ratio * duration;
    setCurrent(el.currentTime);
  }

  const fmt = (s: number) => (!Number.isFinite(s) || s < 0 ? "00:00" : `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`);
  const progress = duration > 0 ? Math.min(1, Math.max(0, current / duration)) : 0;

  // 峰值解码未完成/失败时的装饰柱（保留原占位观感，不做假波形承诺）。
  const bars = [0.35, 0.55, 0.8, 0.45, 0.95, 0.6, 0.75, 0.4, 0.9, 0.5, 0.7, 0.38, 0.85, 0.55, 0.65, 0.42, 0.78, 0.5, 0.88, 0.36];

  return (
    <div className="relative flex size-full flex-col justify-between bg-transparent p-3" data-audio-player-preview>
      <audio ref={audioRef} src={delivery.src} preload="metadata" className="hidden" />
      <div
        className={`flex min-h-0 flex-1 items-center px-0.5 ${duration > 0 ? "cursor-pointer" : ""}`}
        data-audio-scrubber
        onPointerDown={(event) => event.stopPropagation()}
        onClick={seekWaveform}
      >
        {peaks ? (
          <AudioWaveform peaks={peaks} progress={progress} />
        ) : (
          <div className="flex h-14 w-full items-end gap-[3px]" data-audio-bars aria-hidden="true">
            {bars.map((h, i) => {
              const played = progress > 0 && progress >= i / bars.length;
              return (
                <span
                  key={i}
                  className={`min-w-[3px] flex-1 rounded-sm ${played ? "bg-canvas-emphasis" : "bg-ink/30"}`}
                  style={{ height: `${Math.max(18, h * 100)}%`, opacity: played ? 0.92 : 0.75 }}
                />
              );
            })}
          </div>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2 border-t border-line-soft/60 pt-2">
        <button type="button" className="grid size-7 shrink-0 place-items-center rounded-full border border-line-soft bg-surface-hover/65 text-ink transition hover:bg-surface-hover" aria-label={playing ? "暂停" : "播放"} onClick={(e) => { e.stopPropagation(); toggle(); }} onPointerDown={(e) => e.stopPropagation()}>
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5 translate-x-px" />}
        </button>
        {delivery.refreshing ? <span className="text-[11px] text-ink-muted" role="status">正在恢复…</span> : null}
        <span className="ml-auto text-[11px] tabular-nums text-ink-muted">{fmt(current)} / {fmt(duration)}</span>
      </div>
    </div>
  );
}

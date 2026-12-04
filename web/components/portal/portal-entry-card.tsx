"use client";

import { useRef, useState } from "react";
import { ArrowUpRight, Clapperboard } from "lucide-react";
import type { PortalAction } from "./portal-api";
import type { PortalEntryCardModel } from "./portal-entry-fixtures";

export function PortalEntryCard({ banner, onAction, priority = false }: { banner: PortalEntryCardModel; onAction: (action: PortalAction) => void; priority?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [posterSourceIndex, setPosterSourceIndex] = useState(0);
  const [previewFailed, setPreviewFailed] = useState(false);
  const posterSources = [banner.posterSrc, banner.deliveryUrl, banner.imageAssetId ? portalAssetUrl(banner.imageAssetId) : undefined].filter((source): source is string => Boolean(source));
  const videoUrl = previewFailed ? undefined : banner.previewSrc ?? (banner.videoAssetId ? portalAssetUrl(banner.videoAssetId) : undefined);
  const posterUrl = posterSources[posterSourceIndex];

  const startPreview = () => {
    const video = videoRef.current;
    if (!video) return;
    void video.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };

  const stopPreview = () => {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.currentTime = 0;
    setPlaying(false);
  };

  return (
    <button
      type="button"
      onClick={() => banner.action && onAction(banner.action)}
      onMouseEnter={startPreview}
      onMouseLeave={stopPreview}
      onFocus={startPreview}
      onBlur={stopPreview}
      className="group relative flex min-h-0 min-w-0 flex-col gap-2.5 text-left focus-visible:outline-none motion-reduce:transition-none"
    >
      <span className="relative aspect-video min-h-0 w-full overflow-hidden rounded-xl bg-surface-deep ring-1 ring-inset ring-line-soft/60 transition-[ring-color] duration-200 group-hover:ring-line-strong group-focus-visible:ring-2 group-focus-visible:ring-[var(--brand)]">
        {posterUrl ? <img src={posterUrl} alt="" loading={priority ? "eager" : "lazy"} decoding="async" fetchPriority={priority ? "high" : "auto"} onError={() => setPosterSourceIndex((index) => index + 1)} className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] group-focus-visible:scale-[1.03]" /> : (
          <span className="relative flex size-full flex-col justify-between overflow-hidden bg-[radial-gradient(ellipse_at_22%_18%,color-mix(in_srgb,var(--brand)_20%,transparent),transparent_64%),linear-gradient(155deg,var(--sf-card),var(--sf-deep))] p-4 text-left" aria-label={`${banner.title}，封面暂不可用`}>
            <span className="flex items-center justify-between text-ink-floor/80">
              <Clapperboard className="size-4" aria-hidden="true" />
              <span className="text-[10px] font-medium tracking-[0.14em] uppercase">WORKFLOW</span>
            </span>
            <span className="truncate text-[13px] font-medium tracking-[-0.01em] text-ink-soft">{banner.title}</span>
          </span>
        )}
        {videoUrl ? (
          <video
            ref={videoRef}
            src={videoUrl}
            poster={posterUrl}
            muted
            loop
            playsInline
            preload="metadata"
            aria-label={`${banner.title} 动态预览`}
            onError={() => { setPreviewFailed(true); setPlaying(false); }}
            className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ease-in-out ${playing ? "opacity-100" : "opacity-0"}`}
          />
        ) : null}
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" />
      </span>
      <span className="flex min-w-0 items-start justify-between gap-3 px-0.5">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[14px] font-semibold leading-5 tracking-[-0.015em] text-ink transition-colors duration-150 group-hover:text-[var(--brand)]">{banner.title}</span>
          {banner.description ? <span className="line-clamp-1 text-[12px] leading-5 text-ink-muted">{banner.description}</span> : null}
        </span>
        <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-ink-floor transition-[color,transform] duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden="true" />
      </span>
    </button>
  );
}

function portalAssetUrl(assetId: string) {
  return `/api/backend/api/v1/portal/assets/${encodeURIComponent(assetId)}`;
}

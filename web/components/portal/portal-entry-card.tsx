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
      className="group relative flex min-h-0 min-w-0 flex-col gap-2 rounded-[16px] px-1 pb-2 pt-1 text-left transition-colors duration-150 hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong motion-reduce:transition-none"
    >
      <span className="relative aspect-video min-h-0 w-full overflow-hidden rounded-2xl bg-surface-deep">
        {posterUrl ? <img src={posterUrl} alt="" loading={priority ? "eager" : "lazy"} decoding="async" fetchPriority={priority ? "high" : "auto"} onError={() => setPosterSourceIndex((index) => index + 1)} className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.025] group-focus-visible:scale-[1.025]" /> : (
          <span className="relative flex size-full flex-col items-center justify-center gap-2 overflow-hidden bg-[radial-gradient(circle_at_24%_20%,color-mix(in_srgb,var(--brand)_22%,transparent),transparent_62%),linear-gradient(145deg,var(--sf-card),var(--sf-deep))] px-3 text-center" aria-label={`${banner.title}，封面暂不可用`}>
            <span className="grid size-9 place-items-center rounded-xl border border-line-soft bg-surface-panel/80 text-ink-soft shadow-xs">
              <Clapperboard className="size-4" aria-hidden="true" />
            </span>
            <span className="max-w-full truncate text-[11px] font-medium text-ink-muted">{banner.title}</span>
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
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" />
      </span>
      <span className="flex h-[45px] min-w-0 items-center justify-between px-2 pb-0.5">
        <span className="flex min-w-0 flex-1 items-start gap-1.5">
          <Clapperboard className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden="true" />
          <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
            <span className="truncate text-[12px] font-medium leading-[18px] text-ink sm:text-[14px] sm:leading-[18px]">{banner.title}</span>
            {banner.description ? <span className="line-clamp-1 text-[11px] leading-[16px] text-ink-muted sm:text-[12px]">{banner.description}</span> : null}
          </span>
        </span>
        <span className="pointer-events-none ml-2 flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-hover text-ink opacity-0 transition-opacity duration-300 ease-in-out group-hover:opacity-100 group-focus-visible:opacity-100">
          <ArrowUpRight className="size-4" />
        </span>
      </span>
    </button>
  );
}

function portalAssetUrl(assetId: string) {
  return `/api/backend/api/v1/portal/assets/${encodeURIComponent(assetId)}`;
}

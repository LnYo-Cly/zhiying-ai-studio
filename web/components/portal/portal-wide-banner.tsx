"use client";

import { useRef, useState } from "react";
import type { PortalAction } from "./portal-api";

export type PortalWideBannerItem = {
  title: string;
  imageAssetId?: string;
  videoAssetId?: string;
  deliveryUrl?: string;
  posterSrc?: string;
  previewSrc?: string;
  action?: PortalAction;
};

export function PortalWideBanner({
  items,
  onAction,
}: {
  items: PortalWideBannerItem[];
  onAction: (action: PortalAction) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-3 sm:gap-4">
      {items.map((item, index) => (
        <PortalWideBannerCard key={`${item.title}-${index}`} item={item} onAction={onAction} />
      ))}
    </div>
  );
}

function PortalWideBannerCard({
  item,
  onAction,
}: {
  item: PortalWideBannerItem;
  onAction: (action: PortalAction) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [previewFailed, setPreviewFailed] = useState(false);

  const imageSources = [
    item.deliveryUrl,
    item.imageAssetId ? portalAssetUrl(item.imageAssetId) : undefined,
    item.posterSrc,
  ].filter((src): src is string => Boolean(src));
  const imageUrl = imageSources[sourceIndex];
  const imageFailed = sourceIndex >= imageSources.length;
  const videoUrl = previewFailed
    ? undefined
    : (item.previewSrc ?? (item.videoAssetId ? portalAssetUrl(item.videoAssetId) : undefined));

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
      onClick={() => item.action && onAction(item.action)}
      onMouseEnter={startPreview}
      onMouseLeave={stopPreview}
      onFocus={startPreview}
      onBlur={stopPreview}
      className="group relative block w-full overflow-hidden rounded-[16px] bg-[#171b17] text-left transition-transform duration-200 ease-[cubic-bezier(0,0,0.2,1)] hover:scale-[1.01] focus-visible:scale-[1.01] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 motion-reduce:transition-none"
    >
      <span className="relative block aspect-[2/1] w-full overflow-hidden md:aspect-[8/1]">
        {!imageFailed && imageUrl ? (
          <img
            src={imageUrl}
            alt=""
            onError={() => setSourceIndex((idx) => idx + 1)}
            className="absolute inset-0 size-full object-cover"
          />
        ) : (
          <span
            aria-label={`${item.title}，资产加载失败`}
            className="absolute inset-0 size-full bg-gradient-to-br from-white/[0.06] to-white/[0.02]"
          />
        )}
        {videoUrl ? (
          <video
            ref={videoRef}
            src={videoUrl}
            poster={imageUrl}
            muted
            loop
            playsInline
            preload="metadata"
            aria-label={`${item.title} 动态预览`}
            onError={() => {
              setPreviewFailed(true);
              setPlaying(false);
            }}
            className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ease-in-out ${playing ? "opacity-100" : "opacity-0"}`}
          />
        ) : null}
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
        <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end p-4 sm:p-5">
          <span className="line-clamp-2 text-sm font-medium text-[#f7f7f7] sm:text-base">{item.title}</span>
        </span>
      </span>
    </button>
  );
}

function portalAssetUrl(assetId: string) {
  return `/api/backend/api/v1/portal/assets/${encodeURIComponent(assetId)}`;
}

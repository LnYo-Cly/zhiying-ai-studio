"use client";

import { useEffect, useRef, useState } from "react";
import {  } from "lucide-react";
import type { PortalAction } from "./portal-api";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel";
import useEmblaCarousel from "embla-carousel-react";

export type PortalWideBannerItem = {
  title: string;
  imageAssetId?: string;
  deliveryUrl?: string;
  posterSrc?: string;
  previewSrc?: string;
  videoAssetId?: string;
  action?: PortalAction;
};

const AUTOPLAY_MS = 5000;

/** 长条 banner 自动轮播（swiper）：横向滑动轨道（translateX 平移，GPU 加速），
 *  一次显示一张 8:1 宽图，每 5 秒切换，鼠标悬停暂停，左右箭头 + 小圆点。 */
export function PortalWideBanner({ items, onAction }: { items: PortalWideBannerItem[]; onAction: (action: PortalAction) => void }) {
  const count = items.length;
  const [paused, setPaused] = useState(false);

  // 自动播放：embla-autoplay 插件未装，走 setApi + scrollTo（暂停用 ref 标志）。
  const [api, setApi] = useState<ReturnType<typeof useEmblaCarousel>[1] | undefined>(undefined);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    if (!api || paused || count <= 1) return;
    const timer = window.setInterval(() => { api.scrollNext(); }, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [api, paused, count]);

  if (count === 0) return null;

  return (
    <Carousel
      className="relative overflow-hidden rounded-[16px]"
      opts={{ loop: true }}
      setApi={setApi as never}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      aria-label="长条 banner 轮播"
    >
      <CarouselContent className="ml-0">
        {items.map((item, i) => (
          <CarouselItem key={i} className="pl-0">
            <WideBannerSlide item={item} active onAction={onAction} />
          </CarouselItem>
        ))}
      </CarouselContent>

      {count > 1 ? (
        <>
          <CarouselPrevious className="left-2 top-1/2 size-8 -translate-y-1/2 rounded-full bg-black/35 text-ink-soft backdrop-blur-sm hover:bg-black/55" />
          <CarouselNext className="right-2 top-1/2 size-8 -translate-y-1/2 rounded-full bg-black/35 text-ink-soft backdrop-blur-sm hover:bg-black/55" />
        </>
      ) : null}
    </Carousel>
  );
}

function WideBannerSlide({ item, active, onAction }: { item: PortalWideBannerItem; active: boolean; onAction: (action: PortalAction) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const sources = [item.deliveryUrl, item.imageAssetId ? `/api/backend/api/v1/portal/assets/${item.imageAssetId}` : undefined, item.posterSrc].filter((s): s is string => Boolean(s));
  const videoSource = item.previewSrc ?? (item.videoAssetId ? `/api/backend/api/v1/portal/assets/${item.videoAssetId}` : undefined);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (active) { void v.play().catch(() => undefined); } else { v.pause(); }
  }, [active]);

  return (
    <button
      type="button"
      onClick={() => item.action && onAction(item.action)}
      aria-hidden={!active}
      tabIndex={active ? 0 : -1}
      className="relative aspect-[2/1] w-full shrink-0 overflow-hidden sm:aspect-[4/1] lg:aspect-[8/1]"
    >
      {failed || sources.length === 0 ? (
        <span className="grid size-full place-items-center bg-gradient-to-r from-white/[0.06] to-white/[0.02]" aria-label={`${item.title}，暂无封面`} />
      ) : (
        <img src={sources[0]} alt={item.title} onError={() => setFailed(true)} className="size-full object-cover" loading="lazy" />
      )}
      {videoSource && !failed ? (
        <video ref={videoRef} src={videoSource} poster={sources[0]} muted loop playsInline preload="metadata" className="absolute inset-0 size-full object-cover" onError={() => setFailed(true)} />
      ) : null}
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
      <span className="pointer-events-none absolute bottom-2 left-3 z-[1] truncate text-sm font-medium text-ink/90 drop-shadow">{item.title}</span>
    </button>
  );
}

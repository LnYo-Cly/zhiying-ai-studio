"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PortalAction } from "./portal-api";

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
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const go = useCallback((next: number) => setIndex(((next % count) + count) % count), [count]);

  useEffect(() => {
    if (paused || count <= 1) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [paused, count]);

  if (count === 0) return null;

  return (
    <div
      className="relative overflow-hidden rounded-[16px]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      role="region"
      aria-label="长条 banner 轮播"
    >
      {/* 横向滑动轨道：所有幻灯片排成一行，整条平移 */}
      <div className="flex w-full transition-transform duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] will-change-transform motion-reduce:transition-none" style={{ transform: `translateX(-${index * 100}%)` }}>
        {items.map((item, i) => (
          <WideBannerSlide key={i} item={item} active={i === index} onAction={onAction} />
        ))}
      </div>

      {count > 1 ? (
        <>
          <button type="button" onClick={() => go(index - 1)} className="absolute left-2 top-1/2 z-[2] grid size-8 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-ink-soft backdrop-blur-sm transition hover:bg-black/55" aria-label="上一张">
            <ChevronLeft className="size-4" />
          </button>
          <button type="button" onClick={() => go(index + 1)} className="absolute right-2 top-1/2 z-[2] grid size-8 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-ink-soft backdrop-blur-sm transition hover:bg-black/55" aria-label="下一张">
            <ChevronRight className="size-4" />
          </button>
          <div className="absolute bottom-2.5 left-1/2 z-[2] flex -translate-x-1/2 items-center gap-1.5">
            {items.map((_, i) => (
              <button key={i} type="button" onClick={() => go(i)} aria-label={`第 ${i + 1} 张`} className="grid h-6 w-6 place-items-center rounded-full"><span className={`block h-1.5 rounded-full transition-all ${i === index ? "w-5 bg-white/85" : "w-1.5 bg-white/55 hover:bg-surface-hover"}`} /></button>
            ))}
          </div>
        </>
      ) : null}
    </div>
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

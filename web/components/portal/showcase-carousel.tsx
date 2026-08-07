"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PortalAction, ShowcaseBanner } from "./portal-api";
import { MediaPlaceholder } from "./media-placeholder";
import { LoadingSkeleton, AsyncStateCard } from "./async-state";

export function ShowcaseCarousel({ state, banners, onAction }: { state: "loading" | "ready" | "empty" | "error"; banners: ShowcaseBanner[]; onAction: (action: PortalAction) => void }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = banners.length;

  useEffect(() => {
    setActiveIndex((current) => (count ? current % count : 0));
  }, [count]);

  useEffect(() => {
    if (paused || count < 2 || state !== "ready") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const timer = window.setInterval(() => setActiveIndex((current) => (current + 1) % count), 5200);
    return () => window.clearInterval(timer);
  }, [count, paused, state]);

  const move = (delta: number) => setActiveIndex((current) => (current + delta + count) % count);

  return <section aria-labelledby="featured-title" className="mt-12"><SectionHeading eyebrow="精选内容" title="正在发生" actionLabel={count > 1 ? "轮播" : undefined} />{state === "loading" ? <LoadingSkeleton className="mx-auto mt-5 h-[220px] w-full max-w-[860px] sm:h-[290px]" /> : state === "error" ? <div className="mt-5"><AsyncStateCard kind="error" title="精选内容暂时不可用" body="首页接口没有返回 Banner，稍后可以重试。" /></div> : state === "empty" || count === 0 ? <div className="mt-5"><AsyncStateCard kind="empty" title="暂无精选内容" body="后端准备好 Banner 后，这里会显示可操作的创作入口。" /></div> : <div className="relative mt-5" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false); }} onKeyDown={(event) => { if (event.key === "ArrowLeft") { event.preventDefault(); move(-1); } if (event.key === "ArrowRight") { event.preventDefault(); move(1); } }} tabIndex={0} role="region" aria-roledescription="轮播" aria-label="精选内容轮播">
    <div className="relative mx-auto h-[238px] w-full max-w-[900px] overflow-hidden sm:h-[310px]">
      {[-1, 0, 1].map((offset) => { const banner = count > 1 ? banners[(activeIndex + offset + count) % count] : banners[0]; const center = offset === 0; return <button key={`${banner.id}-${offset}`} type="button" onClick={() => center ? (banner.action ? onAction(banner.action) : undefined) : move(offset)} aria-label={center ? banner.title : `${offset < 0 ? "上一个" : "下一个"}：${banner.title}`} className={`absolute left-1/2 top-1/2 h-[calc(100%-20px)] w-[min(76vw,500px)] overflow-hidden rounded-[14px] border text-left outline-none transition-[opacity,transform,box-shadow] duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] focus-visible:ring-2 focus-visible:ring-[#5eead4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#141414] ${center ? "z-20 border-white/20 shadow-[0_22px_60px_rgba(0,0,0,0.38)]" : "z-10 border-white/10 shadow-[0_14px_34px_rgba(0,0,0,0.24)]"}`} style={{ opacity: center ? 1 : 0.64, transform: `translate(-50%, -50%) translateX(${offset * 78}%) rotateY(${offset * -10}deg) scale(${center ? 1 : 0.9})` }}><MediaPlaceholder assetId={banner.imageAssetId} label={banner.title} /><span className="absolute inset-x-0 bottom-0 border-t border-white/10 bg-[#171717]/90 px-4 py-3"><span className="block truncate text-sm font-semibold text-white">{banner.title}</span><span className="mt-1 block text-[11px] text-white/45">资产预览待接入</span></span></button>; })}
    </div>
    {count > 1 ? <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-3"><button type="button" onClick={() => move(-1)} aria-label="上一个 Banner" className="grid size-10 place-items-center rounded-lg border border-white/10 bg-[#1d1d1d] text-white/60 transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 active:scale-[0.96]"><ChevronLeft className="size-4" aria-hidden="true" /></button><div className="flex items-center gap-1.5" aria-label={`${activeIndex + 1} / ${count}`}>{banners.map((banner, index) => <button key={banner.id} type="button" onClick={() => setActiveIndex(index)} aria-label={`跳到第 ${index + 1} 张`} aria-current={index === activeIndex ? "true" : undefined} className={`h-1 rounded-full transition-[background-color,width] duration-300 ${index === activeIndex ? "w-6 bg-white" : "w-1.5 bg-white/30"}`} />)}</div><button type="button" onClick={() => move(1)} aria-label="下一个 Banner" className="grid size-10 place-items-center rounded-lg border border-white/10 bg-[#1d1d1d] text-white/60 transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 active:scale-[0.96]"><ChevronRight className="size-4" aria-hidden="true" /></button></div> : null}
  </div>}
  </section>;
}

export function SectionHeading({ eyebrow, title, actionLabel }: { eyebrow: string; title: string; actionLabel?: string }) {
  return <div className="flex items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#5eead4]">{eyebrow}</p><h2 id={eyebrow === "精选内容" ? "featured-title" : undefined} className="mt-2 text-xl font-semibold text-white sm:text-2xl">{title}</h2></div>{actionLabel ? <span className="text-xs text-white/35">{actionLabel}</span> : null}</div>;
}

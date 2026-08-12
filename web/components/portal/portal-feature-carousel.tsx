"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

// 知影自有能力（静态文案，不依赖后端数据），用于首页 hero 能力轮播。
const FEATURE_SLIDES = [
  { badge: "3D", title: "导演台", desc: "复杂构图与机位，3D 预演一键搞定", gradient: "from-[#1e3a4a] to-[#202225]" },
  { badge: "新", title: "智能剪辑", desc: "多段素材按节奏自动拼接成片", gradient: "from-[#123a37] to-[#202225]" },
  { badge: "SD 2.5", title: "逐帧拉片", desc: "逐帧拆解视频，提取关键帧与镜头清单", gradient: "from-[#26264a] to-[#202225]" },
  { badge: "一致性", title: "角色锁定", desc: "三视图锁定，全剧形象稳定复用", gradient: "from-[#17362d] to-[#202225]" },
  { badge: "多模型", title: "视频生成", desc: "Seedance / Kling 多模型候选快选", gradient: "from-[#34224d] to-[#202225]" },
] as const;

const AUTOPLAY_MS = 5000;

export function PortalFeatureCarousel({ onCreateCanvas }: { onCreateCanvas: () => void }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = FEATURE_SLIDES.length;

  const go = useCallback((next: number) => setIndex(((next % count) + count) % count), [count]);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [paused, count]);

  const slide = FEATURE_SLIDES[index];

  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-white/[0.06] bg-[#1c1c1c]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      role="region"
      aria-label="能力轮播"
    >
      <div className={`relative flex min-h-[136px] items-center gap-4 bg-gradient-to-br ${slide.gradient} px-5 py-4 transition-[background] duration-500 sm:px-7`}>
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(255,255,255,.06),transparent_40%)]" />
        <div className="relative z-[1] flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="w-fit rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-bold tracking-wide text-white/80 backdrop-blur-sm">{slide.badge}</span>
          <h3 className="m-0 text-lg font-bold leading-6 text-white sm:text-xl">{slide.title}</h3>
          <p className="m-0 text-[13px] leading-5 text-white/65">{slide.desc}</p>
          <button type="button" onClick={onCreateCanvas} className="mt-1 w-fit rounded-lg bg-[#a8e6c1] px-3.5 py-1.5 text-[12px] font-bold text-[#141414] transition hover:bg-[#bff0d1]">立即体验</button>
        </div>
      </div>

      <button type="button" onClick={() => go(index - 1)} className="absolute left-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white/80 backdrop-blur-sm transition hover:bg-black/55" aria-label="上一张"><ChevronLeft className="size-4" /></button>
      <button type="button" onClick={() => go(index + 1)} className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white/80 backdrop-blur-sm transition hover:bg-black/55" aria-label="下一张"><ChevronRight className="size-4" /></button>

      <div className="absolute bottom-2.5 left-1/2 z-[1] flex -translate-x-1/2 items-center gap-1.5">
        {FEATURE_SLIDES.map((item, i) => (
          <button key={item.title} type="button" onClick={() => go(i)} aria-label={`第 ${i + 1} 张`} className={`h-1.5 rounded-full transition-all ${i === index ? "w-5 bg-white/80" : "w-1.5 bg-white/30 hover:bg-white/50"}`} />
        ))}
      </div>
    </div>
  );
}

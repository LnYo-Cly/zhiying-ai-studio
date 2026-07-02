import {
  ArrowUpRight,
  Camera,
  ChevronDown,
  Clapperboard,
  ImagePlus,
  Layers3,
  Plus,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";

const promptLinks = ["食材茶话会", "猫狗偷玩手机一秒装睡", "港风短剧 · 996", "美短猫的温暖日常"];

const showcaseCards = [
  {
    title: "短剧 Agent",
    desc: "剧本联动画面，解锁影视级画风",
    tag: "New",
    className:
      "bg-[radial-gradient(circle_at_24%_18%,rgba(255,255,255,0.86),transparent_13%),radial-gradient(circle_at_82%_28%,rgba(120,210,255,0.72),transparent_18%),linear-gradient(135deg,#172554_0%,#2563eb_42%,#0f172a_100%)]",
  },
  {
    title: "角色锁定成片",
    desc: "同一主角，多镜头稳定出场",
    tag: "Character",
    className:
      "bg-[radial-gradient(circle_at_70%_24%,rgba(255,235,214,0.88),transparent_17%),radial-gradient(circle_at_38%_45%,rgba(255,255,255,0.38),transparent_18%),linear-gradient(135deg,#3b0764_0%,#e879f9_42%,#111827_100%)]",
  },
  {
    title: "爆款复刻",
    desc: "参考主题、画风和镜头节奏",
    tag: "Seedance",
    className:
      "bg-[radial-gradient(circle_at_30%_22%,rgba(255,255,255,0.72),transparent_16%),radial-gradient(circle_at_72%_44%,rgba(255,181,71,0.7),transparent_18%),linear-gradient(135deg,#7c2d12_0%,#fb7185_46%,#18181b_100%)]",
  },
  {
    title: "一镜到底",
    desc: "多张参考图生成自然转场",
    tag: "Frame Link",
    className:
      "bg-[radial-gradient(circle_at_78%_20%,rgba(255,255,255,0.72),transparent_15%),radial-gradient(circle_at_18%_44%,rgba(167,243,208,0.62),transparent_20%),linear-gradient(135deg,#064e3b_0%,#14b8a6_44%,#020617_100%)]",
  },
];

export default function Home() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-zinc-950 text-white md:bg-[#f7f9fb] md:text-zinc-950">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_48%_18%,rgba(34,211,238,0.52),transparent_24%),radial-gradient(circle_at_22%_36%,rgba(59,130,246,0.42),transparent_28%),radial-gradient(circle_at_78%_44%,rgba(168,85,247,0.36),transparent_28%),linear-gradient(180deg,#020617_0%,#0f172a_58%,#020617_100%)] md:bg-[radial-gradient(circle_at_20%_10%,rgba(76,201,240,0.22),transparent_28%),radial-gradient(circle_at_82%_18%,rgba(124,58,237,0.16),transparent_25%),linear-gradient(180deg,#ffffff_0%,#f7f9fb_58%,#edf7ff_100%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(2,6,23,0.04),rgba(2,6,23,0.72))] md:hidden" />
      <div className="pointer-events-none absolute left-1/2 top-28 hidden h-64 w-[760px] -translate-x-1/2 rounded-full bg-cyan-200/25 blur-3xl md:block" />

      <nav className="relative z-10 flex h-18 items-center justify-between px-5 md:h-20 md:px-10">
        <div className="flex items-center gap-3">
          <div className="grid size-9 place-items-center rounded-2xl bg-black text-white shadow-lg shadow-zinc-900/10">
            <Sparkles className="size-5" />
          </div>
          <span className="text-2xl font-black tracking-tight">知影</span>
        </div>

        <div className="hidden items-center gap-9 text-sm font-medium text-zinc-500 md:flex">
          <a className="text-zinc-950" href="#">
            视频生成
          </a>
          <a href="#">角色一致性</a>
          <a href="#">场景资产</a>
          <a href="#">案例</a>
        </div>

        <div className="hidden items-center gap-3 md:flex">
          <Button variant="ghost" className="hidden rounded-full px-4 md:inline-flex">
            登录
          </Button>
          <Link
            href="/studio"
            className="inline-flex h-11 items-center justify-center rounded-full bg-black px-6 text-sm font-medium text-white transition hover:bg-zinc-800"
          >
            开始创作
          </Link>
        </div>
      </nav>

      <section className="relative z-10 mx-auto flex min-h-[calc(100vh-4.5rem)] max-w-6xl flex-col items-center justify-center px-5 pb-20 text-center md:min-h-[calc(100vh-5rem)] md:justify-start md:pb-10 md:pt-28">
        <h1 className="max-w-5xl text-[2.75rem] font-black leading-[1.04] tracking-[-0.055em] md:text-7xl md:leading-[0.98] md:tracking-[-0.08em] lg:text-8xl">
          <span className="block md:inline">知影，助力灵感</span>
          <span className="block md:inline">稳定成片</span>
        </h1>
        <p className="mt-5 max-w-sm text-base leading-7 text-white/78 md:mt-7 md:max-w-3xl md:text-xl md:leading-8 md:text-zinc-600">
          面向短剧、漫剧、AI 影像创作者的一致性创作助手。把角色、场景和参考图变成可控的连续镜头。
        </p>

        <Link
          href="/studio"
          className="mt-8 inline-flex h-14 w-56 items-center justify-center gap-2 rounded-2xl bg-cyan-400 text-base font-semibold text-zinc-950 transition hover:bg-cyan-300 md:hidden"
        >
          <WandSparkles className="size-5" />
          开始创作
        </Link>

        <div className="mt-8 hidden w-full max-w-4xl rounded-[1.75rem] border border-zinc-200/80 bg-white/92 p-3 text-left shadow-[0_28px_90px_rgba(15,23,42,0.13)] backdrop-blur md:mt-12 md:block md:rounded-[2rem] md:p-4">
          <textarea
            className="min-h-24 w-full resize-none bg-transparent px-2 py-2 text-base leading-7 outline-none placeholder:text-zinc-400 md:min-h-28 md:text-lg md:leading-8"
            placeholder="告诉我，今天想创作一段什么？"
          />

          <div className="flex flex-col gap-3 border-t border-zinc-100 pt-4 md:flex-row md:items-center md:justify-between">
            <div className="hidden flex-wrap items-center gap-2 md:flex">
              <button className="grid size-11 shrink-0 place-items-center rounded-full border border-zinc-200 bg-white text-zinc-700 shadow-sm transition hover:bg-zinc-50 md:size-10">
                <Plus className="size-5" />
              </button>
              <PromptTool icon={<ImagePlus className="size-4" />} label="参考图" />
              <PromptTool icon={<Camera className="size-4" />} label="角色卡" />
              <PromptTool icon={<Layers3 className="size-4" />} label="场景卡" />
              <PromptTool icon={<Clapperboard className="size-4" />} label="Seedance / Kling" />
            </div>

            <Link
              href="/studio"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-black px-7 text-base font-medium text-white transition hover:bg-zinc-800 md:w-auto"
            >
              <WandSparkles className="size-5" />
              立即开始
            </Link>
          </div>
        </div>

        <div className="mt-5 hidden flex-wrap justify-center gap-x-7 gap-y-2 text-sm text-zinc-500 md:flex">
          {promptLinks.map((item) => (
            <a key={item} className="inline-flex items-center gap-1 transition hover:text-zinc-950" href="#">
              {item}
              <ArrowUpRight className="size-3.5" />
            </a>
          ))}
        </div>

        <div className="mt-14 hidden w-full max-w-[970px] grid-cols-4 gap-3 text-left md:grid">
          {showcaseCards.map((card) => (
            <article
              key={card.title}
              className={`group relative h-28 overflow-hidden rounded-[1.5rem] ${card.className} p-4 text-white shadow-[0_18px_50px_rgba(15,23,42,0.16)] md:rounded-[1.65rem]`}
            >
              <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.02),rgba(0,0,0,0.62))]" />
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_45%_35%,transparent_0,rgba(0,0,0,0.18)_54%,rgba(0,0,0,0.48)_100%)] opacity-70" />
              <div className="absolute left-4 top-4 rounded-full bg-cyan-300 px-2.5 py-0.5 text-[11px] font-bold text-zinc-950 shadow-sm">
                {card.tag}
              </div>
              <div className="absolute bottom-4 left-4 right-4">
                <h2 className="text-lg font-bold tracking-[-0.03em] drop-shadow">{card.title}</h2>
                <p className="mt-1 text-xs leading-4 text-white/82 drop-shadow">{card.desc}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function PromptTool({
  icon,
  label,
}: {
  icon: ReactNode;
  label: string;
}) {
  return (
    <button className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-zinc-200 bg-white px-4 text-sm font-medium text-zinc-700 shadow-sm transition hover:border-zinc-300 hover:bg-zinc-50 md:h-10">
      {icon}
      {label}
      <ChevronDown className="size-3.5 text-zinc-400" />
    </button>
  );
}

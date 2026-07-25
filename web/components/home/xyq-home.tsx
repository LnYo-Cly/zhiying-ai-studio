"use client";

import Link from "next/link";
import {
  AtSign,
  Bell,
  ChevronRight,
  Clapperboard,
  Clock3,
  Coins,
  Download,
  Film,
  Folder,
  History,
  ImageIcon,
  Layers3,
  Library,
  LogIn,
  LogOut,
  PenLine,
  Settings,
  Plus,
  Ratio,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";

import { ensureSession, logout, type AuthUser } from "@/lib/auth/auth-client";

const navItems = [
  { label: "创作", icon: Plus, active: true },
  { label: "短剧 Agent", icon: Clapperboard },
  { label: "资产", icon: Folder },
  { label: "创作历史", icon: History, muted: true },
];

const heroCards = [
  { title: "SD 2.0 Mini", desc: "首发试用 Seedance 模型", tag: "新", tone: "from-[#234b51] via-[#17262d] to-[#0f1418]" },
  { title: "短剧 Agent 2.0", desc: "脚本联动画面 · 解锁影视级画风", tag: "Agent", tone: "from-[#4a2d67] via-[#241d38] to-[#111319]" },
  { title: "爆款复刻", desc: "自动解析爆点、参考文案、主题画风", tag: "Hot", tone: "from-[#754b2b] via-[#38231e] to-[#151317]" },
  { title: "一键到底", desc: "多张图片生成连续自然转场", tag: "Flow", tone: "from-[#26523f] via-[#1b2c2d] to-[#101519]" },
];

const promptSeeds = ["雨夜天台短剧，角色回头，镜头缓慢推进", "赛博废土武侠，三镜连贯预告片", "广告导演风格，产品从水面升起", "漫剧女主三视图 + 首帧生成"];

export function XyqHome() {
  const [prompt, setPrompt] = useState("");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const createHref = useMemo(() => {
    const query = new URLSearchParams();
    if (prompt.trim()) query.set("prompt", prompt.trim());
    return `/canvas${query.toString() ? `?${query.toString()}` : ""}`;
  }, [prompt]);

  useEffect(() => {
    let cancelled = false;
    ensureSession()
      .then((current) => {
        if (cancelled) return;
        setUser(current);
        setAuthReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setUser(null);
        setAuthReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  async function handleLogout() {
    setMenuOpen(false);
    await logout();
    setUser(null);
  }

  return (
    <main className="relative min-h-screen overflow-x-hidden bg-[#f3efe8] text-zinc-950">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[640px] bg-[radial-gradient(circle_at_52%_0%,rgba(191,219,254,0.44),transparent_36%),radial-gradient(circle_at_76%_14%,rgba(255,214,165,0.34),transparent_30%),radial-gradient(circle_at_22%_24%,rgba(167,243,208,0.24),transparent_28%),linear-gradient(180deg,#f3efe8_0%,#f7f4ef_48%,rgba(243,239,232,0)_100%)]" />
      <div className="pointer-events-none absolute left-[18%] top-[120px] h-[360px] w-[360px] rounded-full bg-cyan-200/24 blur-3xl" />
      <div className="pointer-events-none absolute right-[8%] top-[86px] h-[420px] w-[420px] rounded-full bg-amber-100/32 blur-3xl" />
      <div className="pointer-events-none absolute inset-x-0 top-[520px] h-[240px] bg-[linear-gradient(180deg,rgba(255,255,255,0)_0%,rgba(255,255,255,0.6)_44%,rgba(255,255,255,0.8)_100%)]" />

      <aside className="fixed left-3 top-3 z-30 hidden h-[calc(100vh-24px)] w-[236px] rounded-[24px] border border-[#e7ded0] bg-[#fbf8f2]/94 p-3 shadow-[0_24px_70px_rgba(15,23,42,0.10)] backdrop-blur-2xl lg:block">
        <Link href="/" className="mb-8 flex items-center gap-3 px-3 py-3">
          <span className="grid size-10 place-items-center rounded-[14px] bg-[#17191d] text-white shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
            <Sparkles className="size-5" />
          </span>
          <span className="text-2xl font-black tracking-[-0.08em]">知影</span>
        </Link>

        <nav className="space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                className={`flex h-12 w-full cursor-pointer items-center gap-3 rounded-[22px] px-4 text-left text-[15px] font-semibold transition duration-200 ${
                  item.active
                    ? "bg-[#1d2024] text-white shadow-[0_12px_28px_rgba(15,23,42,0.16)]"
                    : item.muted
                      ? "text-zinc-400 hover:bg-white"
                      : "text-zinc-800 hover:bg-white/90"
                }`}
              >
                <Icon className="size-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="mt-8 rounded-[22px] bg-[#1d2024] p-4 text-white shadow-[0_18px_44px_rgba(15,23,42,0.20)]">
          <div className="flex items-center justify-between">
            <span className="text-sm font-black">M1 一致性切片</span>
            <span className="rounded-full bg-emerald-400 px-2 py-0.5 text-[10px] font-black text-emerald-950">LOCAL</span>
          </div>
          <p className="mt-2 text-xs leading-5 text-white/62">角色卡、场景卡、分镜、首尾帧先跑通；真实生成后再接后端。</p>
        </div>
      </aside>

      <section className="relative z-10 min-h-screen px-4 pb-10 pt-4 lg:pl-[272px] lg:pr-6">
        <header className="mx-auto flex h-14 max-w-[1260px] items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 lg:hidden">
            <span className="grid size-9 place-items-center rounded-xl bg-zinc-950 text-white"><Sparkles className="size-5" /></span>
            <span className="text-2xl font-black tracking-[-0.08em]">知影</span>
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <TopPill icon={Download} label="下载客户端" />
            <button className="hidden h-10 rounded-full border border-[#e8dfd3] bg-white/76 px-4 text-sm font-bold text-zinc-900 shadow-sm backdrop-blur transition hover:bg-white md:block">CLI/API</button>
            <button className="hidden h-10 items-center gap-2 rounded-full border border-[#e8dfd3] bg-white/76 px-4 text-sm font-black text-zinc-900 shadow-sm backdrop-blur transition hover:bg-white md:inline-flex">
              <Coins className="size-4 text-violet-600" /> 88&nbsp; 优惠开会员
            </button>
            <button className="grid size-10 place-items-center rounded-full border border-[#e8dfd3] bg-white/76 text-zinc-800 shadow-sm backdrop-blur transition hover:bg-white">
              <Bell className="size-4" />
            </button>
            {authReady && user ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  aria-label="打开账户菜单"
                  aria-expanded={menuOpen}
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-[#e8dfd3] bg-white/76 py-1 pl-1 pr-3 text-sm font-black text-zinc-800 shadow-sm backdrop-blur transition hover:bg-white"
                >
                  <span className="grid size-8 place-items-center rounded-full bg-[#1d2024] text-xs font-black text-white">
                    {(user.displayName || user.email || "U").trim().slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden max-w-[96px] truncate md:inline">{user.displayName || user.email}</span>
                </button>
                {menuOpen ? (
                  <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-[240px] overflow-hidden rounded-[18px] border border-[#e8dfd3] bg-white/95 shadow-[0_24px_60px_rgba(15,23,42,0.18)] backdrop-blur-xl">
                    <div className="border-b border-zinc-100 px-4 py-3">
                      <div className="text-sm font-black text-zinc-950">{user.displayName || "创作者"}</div>
                      <div className="mt-1 truncate text-xs text-zinc-500">{user.email}</div>
                    </div>
                    <div className="px-2 py-2">
                      <div className="flex items-center justify-between rounded-[12px] px-3 py-2 text-sm text-zinc-700">
                        <span className="inline-flex items-center gap-2 font-bold"><Coins className="size-4 text-violet-600" />积分</span>
                        <span className="font-black text-zinc-950">88</span>
                      </div>
                      <div className="flex items-center justify-between rounded-[12px] px-3 py-2 text-sm text-zinc-700">
                        <span className="inline-flex items-center gap-2 font-bold"><Sparkles className="size-4 text-amber-500" />会员</span>
                        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-black text-zinc-700">Free</span>
                      </div>
                      <button type="button" className="mt-1 flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm font-bold text-zinc-700 transition hover:bg-zinc-50">
                        <Settings className="size-4" />
                        个人设置
                      </button>
                      <button type="button" onClick={handleLogout} className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm font-bold text-zinc-700 transition hover:bg-zinc-50">
                        <LogOut className="size-4" />
                        退出登录
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <Link href="/login?returnTo=%2F" aria-label="登录" className="inline-flex h-10 items-center gap-2 rounded-full border border-[#e8dfd3] bg-white/76 px-3 text-sm font-black text-zinc-800 shadow-sm backdrop-blur transition hover:bg-white md:px-4">
                <LogIn className="size-4" /> 登录
              </Link>
            )}
            <Link href={createHref} className="inline-flex h-10 items-center gap-2 rounded-full bg-[#1d2024] px-5 text-sm font-black text-white shadow-[0_12px_28px_rgba(15,23,42,0.20)] transition hover:-translate-y-0.5 hover:bg-[#111317]">
              进入画布 <ChevronRight className="size-4" />
            </Link>
          </div>
        </header>

        <div className="mx-auto mt-16 flex max-w-[1160px] flex-col items-center text-center lg:mt-20">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/72 px-4 py-2 text-xs font-black uppercase tracking-[0.22em] text-zinc-500 shadow-[0_10px_30px_rgba(15,23,42,0.08)] backdrop-blur">
            <span className="size-2 rounded-full bg-emerald-400" />
            Creative Workbench
          </div>
          <h1 className="mt-5 max-w-[880px] text-[40px] font-black leading-[1.08] tracking-[-0.08em] text-zinc-950 md:text-[54px] xl:text-[62px]">
            Hi，和知影一起
            <span className="block">把角色、场景、分镜串成片</span>
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-zinc-600 md:text-lg">
            把资产、模型参考和首尾帧收拢到一条可控的创作流水线，让短剧、漫剧和影视感视频都能稳定落地。
          </p>

          <div className="mt-7 inline-flex rounded-full border border-white/80 bg-white/84 p-1 shadow-[0_18px_54px_rgba(15,23,42,0.14)] backdrop-blur-xl">
            <button className="rounded-full bg-[#1d2024] px-6 py-2 text-sm font-black text-white shadow-[0_8px_20px_rgba(15,23,42,0.18)]">创作 Agent</button>
            <button className="rounded-full px-6 py-2 text-sm font-bold text-zinc-600 transition hover:text-zinc-950">短剧 Agent</button>
          </div>

          <div className="mt-5 w-full max-w-[880px] rounded-[28px] border border-white/85 bg-[#fffdf8]/94 p-3 text-left shadow-[0_30px_90px_rgba(15,23,42,0.18)] backdrop-blur-2xl">
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="描述你的想法，可用 @ 引用图片、文本、音频或视频作为参考。"
              className="min-h-[92px] w-full resize-none bg-transparent px-3 py-3 text-[17px] leading-7 text-zinc-900 outline-none placeholder:text-zinc-400"
            />
            <div className="flex flex-col gap-3 border-t border-zinc-200/70 px-1 pt-3 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-zinc-700">
                <ToolChip round icon={Plus} label="" />
                <ToolChip icon={Layers3} label="模型" active />
                <ToolChip icon={WandSparkles} label="创意助手" accent />
                <ToolChip icon={Ratio} label="比例" />
                <ToolChip icon={Clock3} label="自动时长" />
                <ToolChip icon={AtSign} label="引用" />
              </div>
              <Link href={createHref} className="inline-flex h-12 items-center justify-center rounded-full bg-[#1d2024] px-7 text-sm font-black text-white shadow-[0_12px_28px_rgba(15,23,42,0.18)] transition hover:-translate-y-0.5 hover:bg-[#111317]">
                立即生成
              </Link>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {promptSeeds.map((seed) => (
              <button key={seed} onClick={() => setPrompt(seed)} className="rounded-full border border-white/70 bg-white/82 px-4 py-2 text-sm font-semibold text-zinc-800 shadow-sm backdrop-blur transition hover:bg-white">
                {seed}
              </button>
            ))}
          </div>
        </div>

        <div className="mx-auto mt-10 grid max-w-[1160px] gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {heroCards.map((card) => (
              <Link key={card.title} href={createHref} className={`group relative min-h-[112px] overflow-hidden rounded-[12px] bg-gradient-to-br ${card.tone} text-left text-white shadow-[0_18px_48px_rgba(15,23,42,0.20)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_24px_70px_rgba(15,23,42,0.26)]`}>
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_74%_18%,rgba(255,255,255,0.22),transparent_18%),linear-gradient(135deg,transparent_34%,rgba(255,255,255,0.08)_35%,transparent_36%)] transition duration-500 group-hover:scale-105" />
                <div className="relative z-10 flex h-full min-h-[112px] flex-col justify-end p-4">
                  <div className="mb-2 w-fit rounded-full bg-lime-300 px-2 py-0.5 text-[10px] font-black text-zinc-950">{card.tag}</div>
                  <h2 className="text-base font-black tracking-[-0.04em] drop-shadow">{card.title}</h2>
                  <p className="mt-1 text-xs leading-4 text-white/76 drop-shadow">{card.desc}</p>
                </div>
              </Link>
            ))}
          </section>

          <section className="overflow-hidden rounded-[24px] border border-[#1e2127] bg-[radial-gradient(circle_at_50%_44%,rgba(82,82,91,0.18),transparent_34%),linear-gradient(180deg,#17191d,#0d0f12)] p-4 text-white shadow-[0_24px_70px_rgba(15,23,42,0.24)]">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black tracking-[-0.04em]">专业画布预览</h2>
                <p className="mt-1 text-xs text-white/48">Liblib 式节点编排，服务短剧一致性。</p>
              </div>
              <Link href={createHref} className="text-xs font-black text-cyan-200 transition hover:text-white">打开画布</Link>
            </div>
            <div className="relative h-[142px] overflow-hidden rounded-[18px] border border-white/10 bg-[radial-gradient(circle_at_50%_44%,rgba(82,82,91,0.22),transparent_34%),linear-gradient(transparent_23px,rgba(255,255,255,0.055)_24px),linear-gradient(90deg,transparent_23px,rgba(255,255,255,0.055)_24px)] bg-[size:auto,24px_24px,24px_24px]">
              <MiniNode className="left-5 top-7" icon={PenLine} label="分镜" />
              <MiniNode className="left-[118px] top-4" icon={ImageIcon} label="角色" active />
              <MiniNode className="right-6 top-14" icon={Film} label="视频" />
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1 rounded-xl border border-white/10 bg-white/10 p-1 backdrop-blur">
                {[Plus, Library, WandSparkles].map((Icon, index) => (
                  <span key={index} className="grid size-7 place-items-center rounded-lg bg-white/8 text-white/70"><Icon className="size-4" /></span>
                ))}
              </div>
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}

function TopPill({ icon: Icon, label }: { icon: ComponentType<{ className?: string }>; label: string }) {
  return (
    <button className="hidden h-10 items-center gap-2 rounded-full border border-white/70 bg-white/80 px-4 text-sm font-bold text-zinc-900 shadow-sm backdrop-blur transition hover:bg-white md:inline-flex">
      <Icon className="size-4" />
      {label}
    </button>
  );
}

function ToolChip({ icon: Icon, label, active = false, accent = false, round = false }: { icon: ComponentType<{ className?: string }>; label: string; active?: boolean; accent?: boolean; round?: boolean }) {
  return (
    <button className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full px-3 transition duration-200 ${round ? "w-10 bg-zinc-100 px-0" : active ? "bg-zinc-100 text-zinc-950" : "hover:bg-zinc-100"}`}>
      <Icon className={`size-4 ${accent ? "text-violet-600" : ""}`} />
      {label ? <span>{label}</span> : null}
    </button>
  );
}

function MiniNode({ className, icon: Icon, label, active = false }: { className: string; icon: ComponentType<{ className?: string }>; label: string; active?: boolean }) {
  return (
    <div className={`absolute flex h-12 items-center gap-2 rounded-2xl border px-3 text-xs font-black shadow-2xl ${className} ${active ? "border-cyan-300/60 bg-cyan-300/16 text-cyan-100" : "border-white/12 bg-white/8 text-white/82"}`}>
      <Icon className="size-4" />
      {label}
    </div>
  );
}

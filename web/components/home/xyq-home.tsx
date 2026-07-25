"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AtSign,
  Check,
  ChevronRight,
  Clock3,
  Coins,
  Film,
  Folder,
  LayoutGrid,
  LogIn,
  LogOut,
  PenLine,
  Plus,
  Ratio,
  Settings,
  Layers3,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
} from "react";

import { ensureSession, logout, type AuthUser } from "@/lib/auth/auth-client";

const promptSeeds = [
  "雨夜天台短剧，角色回头，镜头缓慢推进",
  "赛博废土武侠，三镜连贯预告片",
  "广告导演风格，产品从水面升起",
  "漫剧女主三视图 + 首帧生成",
];

const modelOptions = [
  { id: "auto", label: "自动" },
  { id: "seedance", label: "Seedance" },
  { id: "kling", label: "Kling" },
] as const;

const ratioOptions = [
  { id: "9:16", label: "9:16" },
  { id: "16:9", label: "16:9" },
  { id: "1:1", label: "1:1" },
] as const;

const durationOptions = [
  { id: "auto", label: "自动时长" },
  { id: "5", label: "约 5 秒" },
  { id: "10", label: "约 10 秒" },
] as const;

type MenuKey = "model" | "ratio" | "duration" | null;

export function XyqHome() {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState<(typeof modelOptions)[number]["id"]>("auto");
  const [ratio, setRatio] = useState<(typeof ratioOptions)[number]["id"]>("9:16");
  const [duration, setDuration] = useState<(typeof durationOptions)[number]["id"]>("auto");
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const [toolHint, setToolHint] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const toolsRef = useRef<HTMLDivElement | null>(null);

  const canGenerate = prompt.trim().length > 0;

  const launchHref = useMemo(() => buildCanvasHref({ prompt, model, ratio, duration }), [prompt, model, ratio, duration]);
  const blankCanvasHref = "/canvas";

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
    if (!menuOpen && !openMenu) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (menuOpen && !menuRef.current?.contains(target)) setMenuOpen(false);
      if (openMenu && !toolsRef.current?.contains(target)) setOpenMenu(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setOpenMenu(null);
      }
    }
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen, openMenu]);

  useEffect(() => {
    if (!toolHint) return;
    const timer = window.setTimeout(() => setToolHint(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toolHint]);

  async function handleLogout() {
    setMenuOpen(false);
    await logout();
    setUser(null);
  }

  function handleGenerate(event?: FormEvent) {
    event?.preventDefault();
    if (!canGenerate) {
      setToolHint("先写一句想法，再开始创作");
      return;
    }
    router.push(launchHref);
  }

  const modelLabel = modelOptions.find((item) => item.id === model)?.label ?? "模型";
  const ratioLabel = ratioOptions.find((item) => item.id === ratio)?.label ?? "比例";
  const durationLabel = durationOptions.find((item) => item.id === duration)?.label ?? "时长";

  return (
    <main className="relative min-h-screen overflow-x-hidden bg-[#f3efe8] text-zinc-950">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[640px] bg-[radial-gradient(circle_at_52%_0%,rgba(191,219,254,0.44),transparent_36%),radial-gradient(circle_at_76%_14%,rgba(255,214,165,0.34),transparent_30%),radial-gradient(circle_at_22%_24%,rgba(167,243,208,0.24),transparent_28%),linear-gradient(180deg,#f3efe8_0%,#f7f4ef_48%,rgba(243,239,232,0)_100%)]" />
      <div className="pointer-events-none absolute left-[18%] top-[120px] h-[360px] w-[360px] rounded-full bg-cyan-200/24 blur-3xl" />
      <div className="pointer-events-none absolute right-[8%] top-[86px] h-[420px] w-[420px] rounded-full bg-amber-100/32 blur-3xl" />

      <aside className="fixed left-3 top-3 z-30 hidden h-[calc(100vh-24px)] w-[236px] rounded-[24px] border border-[#e7ded0] bg-[#fbf8f2]/94 p-3 shadow-[0_24px_70px_rgba(15,23,42,0.10)] backdrop-blur-2xl lg:block">
        <Link href="/" className="mb-8 flex items-center gap-3 px-3 py-3">
          <span className="grid size-10 place-items-center rounded-[14px] bg-[#17191d] text-white shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
            <Sparkles className="size-5" />
          </span>
          <span className="text-2xl font-black tracking-[-0.08em]">知影</span>
        </Link>

        <nav className="space-y-1.5">
          <Link
            href="/"
            className="flex h-12 w-full items-center gap-3 rounded-[22px] bg-[#1d2024] px-4 text-left text-[15px] font-semibold text-white shadow-[0_12px_28px_rgba(15,23,42,0.16)]"
          >
            <Plus className="size-4" />
            创作
          </Link>
          <Link
            href={blankCanvasHref}
            className="flex h-12 w-full items-center gap-3 rounded-[22px] px-4 text-left text-[15px] font-semibold text-zinc-800 transition hover:bg-white/90"
          >
            <LayoutGrid className="size-4" />
            空白画布
          </Link>
          <button
            type="button"
            disabled
            title="资产库稍后开放"
            className="flex h-12 w-full cursor-not-allowed items-center gap-3 rounded-[22px] px-4 text-left text-[15px] font-semibold text-zinc-400"
          >
            <Folder className="size-4" />
            资产
          </button>
        </nav>
      </aside>

      <section className="relative z-10 min-h-screen px-4 pb-10 pt-4 lg:pl-[272px] lg:pr-6">
        <header className="mx-auto flex h-14 max-w-[1260px] items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 lg:hidden">
            <span className="grid size-9 place-items-center rounded-xl bg-zinc-950 text-white">
              <Sparkles className="size-5" />
            </span>
            <span className="text-2xl font-black tracking-[-0.08em]">知影</span>
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <Link
              href={blankCanvasHref}
              className="hidden h-10 items-center gap-2 rounded-full border border-[#e8dfd3] bg-white/76 px-4 text-sm font-bold text-zinc-800 shadow-sm backdrop-blur transition hover:bg-white md:inline-flex"
            >
              <LayoutGrid className="size-4" />
              空白画布
            </Link>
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
                        <span className="inline-flex items-center gap-2 font-bold">
                          <Coins className="size-4 text-violet-600" />
                          积分
                        </span>
                        <span className="font-black text-zinc-950">88</span>
                      </div>
                      <div className="flex items-center justify-between rounded-[12px] px-3 py-2 text-sm text-zinc-700">
                        <span className="inline-flex items-center gap-2 font-bold">
                          <Sparkles className="size-4 text-amber-500" />
                          会员
                        </span>
                        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-black text-zinc-700">Free</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setToolHint("个人设置即将开放");
                        }}
                        className="mt-1 flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm font-bold text-zinc-700 transition hover:bg-zinc-50"
                      >
                        <Settings className="size-4" />
                        个人设置
                      </button>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm font-bold text-zinc-700 transition hover:bg-zinc-50"
                      >
                        <LogOut className="size-4" />
                        退出登录
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <Link
                href="/login?returnTo=%2F"
                aria-label="登录"
                className="inline-flex h-10 items-center gap-2 rounded-full border border-[#e8dfd3] bg-white/76 px-3 text-sm font-black text-zinc-800 shadow-sm backdrop-blur transition hover:bg-white md:px-4"
              >
                <LogIn className="size-4" /> 登录
              </Link>
            )}
          </div>
        </header>

        <div className="mx-auto mt-16 flex max-w-[1160px] flex-col items-center text-center lg:mt-20">
          <h1 className="max-w-[880px] text-[40px] font-black leading-[1.08] tracking-[-0.08em] text-zinc-950 md:text-[54px] xl:text-[62px]">
            Hi，和知影一起
            <span className="block">把角色、场景、分镜串成片</span>
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-zinc-600 md:text-lg">
            写清你的短剧想法，进入画布后会自动铺开可编辑初稿；之后可手改节点，也可继续和 Agent 共驾。
          </p>

          <form
            onSubmit={handleGenerate}
            className="mt-8 w-full max-w-[880px] rounded-[28px] border border-white/85 bg-[#fffdf8]/94 p-3 text-left shadow-[0_30px_90px_rgba(15,23,42,0.18)] backdrop-blur-2xl"
          >
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  handleGenerate();
                }
              }}
              rows={4}
              placeholder="描述你的想法，例如：雨夜天台短剧，女主回头，三镜连贯，竖屏。"
              aria-label="创作想法"
              className="min-h-[120px] w-full resize-none bg-transparent px-3 py-3 text-[15px] leading-7 text-zinc-900 outline-none placeholder:text-zinc-400"
            />
            <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-zinc-100/90 px-1 pt-3" ref={toolsRef}>
              <ToolChip
                icon={Plus}
                round
                ariaLabel="添加参考"
                onClick={() => {
                  setOpenMenu(null);
                  setToolHint("参考上传将在画布会话中联动，先写提示词即可开始");
                }}
              />
              <div className="relative">
                <ToolChip
                  icon={Layers3}
                  label={modelLabel}
                  active={openMenu === "model" || model !== "auto"}
                  expanded={openMenu === "model"}
                  onClick={() => setOpenMenu(openMenu === "model" ? null : "model")}
                />
                {openMenu === "model" ? (
                  <OptionMenu
                    options={modelOptions.map((item) => ({ id: item.id, label: item.label }))}
                    value={model}
                    onSelect={(id) => {
                      setModel(id as typeof model);
                      setOpenMenu(null);
                    }}
                  />
                ) : null}
              </div>
              <ToolChip
                icon={WandSparkles}
                label="创意助手"
                accent
                onClick={() => {
                  setOpenMenu(null);
                  setToolHint("创意助手会在画布 Agent 中接手，先提交想法");
                }}
              />
              <div className="relative">
                <ToolChip
                  icon={Ratio}
                  label={ratioLabel}
                  active={openMenu === "ratio" || ratio !== "9:16"}
                  expanded={openMenu === "ratio"}
                  onClick={() => setOpenMenu(openMenu === "ratio" ? null : "ratio")}
                />
                {openMenu === "ratio" ? (
                  <OptionMenu
                    options={ratioOptions.map((item) => ({ id: item.id, label: item.label }))}
                    value={ratio}
                    onSelect={(id) => {
                      setRatio(id as typeof ratio);
                      setOpenMenu(null);
                    }}
                  />
                ) : null}
              </div>
              <div className="relative">
                <ToolChip
                  icon={Clock3}
                  label={durationLabel}
                  active={openMenu === "duration" || duration !== "auto"}
                  expanded={openMenu === "duration"}
                  onClick={() => setOpenMenu(openMenu === "duration" ? null : "duration")}
                />
                {openMenu === "duration" ? (
                  <OptionMenu
                    options={durationOptions.map((item) => ({ id: item.id, label: item.label }))}
                    value={duration}
                    onSelect={(id) => {
                      setDuration(id as typeof duration);
                      setOpenMenu(null);
                    }}
                  />
                ) : null}
              </div>
              <ToolChip
                icon={AtSign}
                label="引用"
                onClick={() => {
                  setOpenMenu(null);
                  setToolHint("资产 @ 引用在画布内生效，首页先带上文字想法");
                }}
              />
              <div className="ml-auto flex items-center gap-2">
                {toolHint ? <span className="hidden max-w-[220px] truncate text-xs font-semibold text-zinc-500 sm:inline">{toolHint}</span> : null}
                <button
                  type="submit"
                  disabled={!canGenerate}
                  aria-disabled={!canGenerate}
                  title={canGenerate ? "进入画布并带入想法" : "先写一句想法"}
                  className={`inline-flex h-12 items-center justify-center rounded-full px-7 text-sm font-black shadow-[0_12px_28px_rgba(15,23,42,0.18)] transition ${
                    canGenerate
                      ? "bg-[#1d2024] text-white hover:-translate-y-0.5 hover:bg-[#111317]"
                      : "cursor-not-allowed bg-zinc-200 text-zinc-400 shadow-none"
                  }`}
                >
                  立即生成
                  <ChevronRight className="ml-1 size-4" />
                </button>
              </div>
            </div>
          </form>

          <div className="mt-5 flex max-w-[880px] flex-wrap justify-center gap-2">
            {promptSeeds.map((seed) => (
              <button
                key={seed}
                type="button"
                onClick={() => setPrompt(seed)}
                className="rounded-full border border-white/70 bg-white/82 px-4 py-2 text-sm font-semibold text-zinc-800 shadow-sm backdrop-blur transition hover:bg-white"
              >
                {seed}
              </button>
            ))}
          </div>
        </div>

        <div className="mx-auto mt-10 max-w-[880px]">
          <section className="overflow-hidden rounded-[24px] border border-[#1e2127] bg-[radial-gradient(circle_at_50%_44%,rgba(82,82,91,0.18),transparent_34%),linear-gradient(180deg,#17191d,#0d0f12)] p-4 text-white shadow-[0_24px_70px_rgba(15,23,42,0.24)]">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="text-left">
                <h2 className="text-base font-black tracking-[-0.08em]">画布工作区</h2>
                <p className="mt-1 text-xs text-white/48">有想法就生成初稿；也可以先打开空白画布手搭节点。</p>
              </div>
              <div className="flex items-center gap-3">
                <Link href={blankCanvasHref} className="text-xs font-black text-white/70 transition hover:text-white">
                  空白画布
                </Link>
                <button
                  type="button"
                  disabled={!canGenerate}
                  onClick={() => handleGenerate()}
                  className={`text-xs font-black transition ${canGenerate ? "text-cyan-200 hover:text-white" : "cursor-not-allowed text-white/30"}`}
                >
                  带想法进入
                </button>
              </div>
            </div>
            <div className="relative h-[142px] overflow-hidden rounded-[18px] border border-white/10 bg-[radial-gradient(circle_at_50%_44%,rgba(82,82,91,0.22),transparent_34%),linear-gradient(transparent_23px,rgba(255,255,255,0.055)_24px),linear-gradient(90deg,transparent_23px,rgba(255,255,255,0.055)_24px)] bg-[size:auto,24px_24px,24px_24px]">
              <MiniNode className="left-5 top-7" icon={PenLine} label="分镜" />
              <MiniNode className="left-[118px] top-4" icon={Sparkles} label="角色" active />
              <MiniNode className="right-6 top-14" icon={Film} label="视频" />
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}

function buildCanvasHref(input: {
  prompt: string;
  model: string;
  ratio: string;
  duration: string;
}) {
  const query = new URLSearchParams();
  const trimmed = input.prompt.trim();
  if (trimmed) query.set("prompt", trimmed);
  if (input.model && input.model !== "auto") query.set("model", input.model);
  if (input.ratio && input.ratio !== "9:16") query.set("ratio", input.ratio);
  if (input.duration && input.duration !== "auto") query.set("duration", input.duration);
  const qs = query.toString();
  return qs ? `/canvas?${qs}` : "/canvas";
}

function ToolChip({
  icon: Icon,
  label,
  ariaLabel,
  active = false,
  accent = false,
  round = false,
  expanded,
  onClick,
}: {
  icon: ComponentType<{ className?: string }>;
  label?: string;
  ariaLabel?: string;
  active?: boolean;
  accent?: boolean;
  round?: boolean;
  expanded?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel ?? label}
      aria-expanded={expanded}
      className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full px-3 transition duration-200 ${
        round ? "w-10 bg-zinc-100 px-0" : active ? "bg-zinc-100 text-zinc-950" : "hover:bg-zinc-100"
      }`}
    >
      <Icon className={`size-4 ${accent ? "text-violet-600" : ""}`} />
      {label ? <span className="text-sm font-semibold">{label}</span> : null}
    </button>
  );
}

function OptionMenu({
  options,
  value,
  onSelect,
}: {
  options: Array<{ id: string; label: string }>;
  value: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="absolute bottom-[calc(100%+8px)] left-0 z-40 min-w-[148px] overflow-hidden rounded-2xl border border-[#e8dfd3] bg-white/95 p-1 shadow-[0_18px_50px_rgba(15,23,42,0.16)] backdrop-blur-xl">
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => onSelect(option.id)}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-semibold transition ${
              selected ? "bg-zinc-100 text-zinc-950" : "text-zinc-700 hover:bg-zinc-50"
            }`}
          >
            {option.label}
            {selected ? <Check className="size-4" /> : null}
          </button>
        );
      })}
    </div>
  );
}

function MiniNode({
  className,
  icon: Icon,
  label,
  active = false,
}: {
  className: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
  active?: boolean;
}) {
  return (
    <div
      className={`absolute flex h-12 items-center gap-2 rounded-2xl border px-3 text-xs font-black shadow-2xl ${className} ${
        active ? "border-cyan-300/60 bg-cyan-300/16 text-cyan-100" : "border-white/12 bg-white/8 text-white/82"
      }`}
    >
      <Icon className="size-4" />
      {label}
    </div>
  );
}



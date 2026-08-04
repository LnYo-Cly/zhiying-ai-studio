"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ensureSession, logout, type AuthUser } from "@/lib/auth/auth-client";
import { HomeCanvasPreview, HomeComposer, HomeHeader, HomeSidebar } from "./home-sections";
import { buildCanvasHref, durationOptions, modelOptions, ratioOptions, type MenuKey } from "./home-data";

export function HomePage() {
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
    ensureSession().then((current) => { if (!cancelled) { setUser(current); setAuthReady(true); } }).catch(() => { if (!cancelled) { setUser(null); setAuthReady(true); } });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!menuOpen && !openMenu) return;
    const onPointerDown = (event: MouseEvent) => { const target = event.target as Node; if (menuOpen && !menuRef.current?.contains(target)) setMenuOpen(false); if (openMenu && !toolsRef.current?.contains(target)) setOpenMenu(null); };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") { setMenuOpen(false); setOpenMenu(null); } };
    window.addEventListener("mousedown", onPointerDown); window.addEventListener("keydown", onKeyDown);
    return () => { window.removeEventListener("mousedown", onPointerDown); window.removeEventListener("keydown", onKeyDown); };
  }, [menuOpen, openMenu]);

  useEffect(() => { if (!toolHint) return; const timer = window.setTimeout(() => setToolHint(null), 2400); return () => window.clearTimeout(timer); }, [toolHint]);

  const handleLogout = async () => { setMenuOpen(false); await logout(); setUser(null); };
  const handleGenerate = (event?: FormEvent) => { event?.preventDefault(); if (!canGenerate) { setToolHint("先写一句想法，再开始创作"); return; } router.push(launchHref); };
  const modelLabel = modelOptions.find((item) => item.id === model)?.label ?? "模型";
  const ratioLabel = ratioOptions.find((item) => item.id === ratio)?.label ?? "比例";
  const durationLabel = durationOptions.find((item) => item.id === duration)?.label ?? "时长";

  return <main className="relative min-h-screen overflow-x-hidden bg-[#f3efe8] text-zinc-950"><div className="pointer-events-none absolute inset-x-0 top-0 h-[640px] bg-[radial-gradient(circle_at_52%_0%,rgba(191,219,254,0.44),transparent_36%),radial-gradient(circle_at_76%_14%,rgba(255,214,165,0.34),transparent_30%),radial-gradient(circle_at_22%_24%,rgba(167,243,208,0.24),transparent_28%),linear-gradient(180deg,#f3efe8_0%,#f7f4ef_48%,rgba(243,239,232,0)_100%)]" /><div className="pointer-events-none absolute left-[18%] top-[120px] h-[360px] w-[360px] rounded-full bg-cyan-200/24 blur-3xl" /><div className="pointer-events-none absolute right-[8%] top-[86px] h-[420px] w-[420px] rounded-full bg-amber-100/32 blur-3xl" /><HomeSidebar blankCanvasHref={blankCanvasHref} /><section className="relative z-10 min-h-screen px-4 pb-10 pt-4 lg:pl-[272px] lg:pr-6"><HomeHeader blankCanvasHref={blankCanvasHref} authReady={authReady} user={user} menuOpen={menuOpen} setMenuOpen={setMenuOpen} menuRef={menuRef} onLogout={handleLogout} onHint={setToolHint} /><div className="mx-auto mt-16 flex max-w-[1160px] flex-col items-center text-center lg:mt-20"><h1 className="max-w-[880px] text-[40px] font-black leading-[1.08] tracking-[-0.08em] text-zinc-950 md:text-[54px] xl:text-[62px]">Hi，和知影一起<span className="block">把角色、场景、分镜串成片</span></h1><p className="mt-5 max-w-2xl text-base leading-7 text-zinc-600 md:text-lg">写清你的短剧想法，进入画布后会自动铺开可编辑初稿；之后可手改节点，也可继续和 Agent 共驾。</p><HomeComposer prompt={prompt} setPrompt={setPrompt} model={model} setModel={setModel} ratio={ratio} setRatio={setRatio} duration={duration} setDuration={setDuration} openMenu={openMenu} setOpenMenu={setOpenMenu} toolHint={toolHint} toolsRef={toolsRef} canGenerate={canGenerate} modelLabel={modelLabel} ratioLabel={ratioLabel} durationLabel={durationLabel} onGenerate={handleGenerate} onHint={setToolHint} /><HomeCanvasPreview canGenerate={canGenerate} blankCanvasHref={blankCanvasHref} onGenerate={() => handleGenerate()} /></div></section></main>;
}

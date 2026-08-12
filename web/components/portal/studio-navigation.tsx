"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ChevronDown, LogIn, LogOut, Plus } from "lucide-react";
import type { AuthUser } from "@/lib/auth/auth-client";
import { StudioBrand } from "@/components/studio/studio-brand";

export function StudioNavigation({
  authReady,
  user,
  onOpenLogin,
  onOpenPublish,
  onLogout,
}: {
  authReady: boolean;
  user: AuthUser | null;
  onOpenLogin: () => void;
  onOpenPublish: () => void;
  onLogout: () => void;
}) {
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) setAccountOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccountOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [accountOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.035] bg-[#141414] text-white">
      <div className="mx-auto flex h-[88px] max-w-none items-center justify-between gap-4 px-5 sm:px-6">
        <StudioBrand />

        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          <button type="button" onClick={onOpenPublish} className="inline-flex h-[50px] items-center gap-2 rounded-[14px] border border-white/15 px-3.5 text-sm font-bold text-white/80 transition-[background-color,border-color,transform] duration-150 hover:border-white/30 hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.97]">
            <Plus className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">发布作品</span>
          </button>

          {authReady && user ? <AccountMenu user={user} open={accountOpen} onToggle={() => setAccountOpen((open) => !open)} onLogout={onLogout} accountRef={accountRef} /> : <button type="button" onClick={onOpenLogin} className="inline-flex h-[50px] items-center gap-2 rounded-[14px] bg-[#f4f4f2] px-4 text-sm font-bold text-[#171717] transition-[background-color,transform] duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 active:scale-[0.97]"><LogIn className="size-4" aria-hidden="true" /><span>注册/登录</span></button>}
        </div>
      </div>
    </header>
  );
}

function AccountMenu({ user, open, onToggle, onLogout, accountRef }: { user: AuthUser; open: boolean; onToggle: () => void; onLogout: () => void; accountRef: RefObject<HTMLDivElement | null> }) {
  return <div className="relative" ref={accountRef}>
    <button type="button" onClick={onToggle} aria-expanded={open} aria-haspopup="menu" className="inline-flex h-[50px] items-center gap-2 rounded-[14px] bg-[#f4f4f2] px-3 text-sm font-bold text-[#171717] transition-[background-color,transform] duration-150 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 active:scale-[0.97]">
      <span className="grid size-7 place-items-center rounded-full bg-[#171717] text-xs font-black text-[#f4f4f2]">{(user.displayName || user.email || "U").trim().slice(0, 1).toUpperCase()}</span>
      <span className="hidden max-w-28 truncate sm:inline">{user.displayName || user.email}</span>
      <ChevronDown className="size-4" aria-hidden="true" />
    </button>
    {open ? <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-56 rounded-xl border border-white/10 bg-[#222222] p-2 text-white shadow-[0_18px_50px_rgba(0,0,0,0.45)]" role="menu">
      <div className="border-b border-white/[0.08] px-3 py-2"><p className="truncate text-sm font-semibold">{user.displayName || "创作者"}</p><p className="mt-1 truncate text-xs text-white/45">{user.email}</p></div>
      <button type="button" role="menuitem" onClick={onLogout} className="mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-white/70 transition-[background-color,color] duration-150 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"><LogOut className="size-4" aria-hidden="true" />退出登录</button>
    </div> : null}
  </div>;
}

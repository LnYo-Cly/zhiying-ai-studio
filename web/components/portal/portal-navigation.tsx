"use client";

import { useState } from "react";
import { CircleHelp, FolderKanban, LayoutGrid, LogIn, LogOut, Menu, Plus, Sparkles, Trophy, X } from "lucide-react";
import type { AuthUser } from "@/lib/auth/auth-client";
import { StudioBrand } from "@/components/studio/studio-brand";

type PortalNavigationProps = {
  authReady: boolean;
  user: AuthUser | null;
  onOpenLogin: () => void;
  onOpenCreate: () => void;
  onOpenProjects: () => void;
  onOpenSkills: () => void;
  onOpenChallenge: () => void;
  onOpenPublish: () => void;
  onLogout: () => void;
};

export function PortalNavigation(props: PortalNavigationProps) {
  const [expanded, setExpanded] = useState(false);
  const authenticated = Boolean(props.authReady && props.user);
  const close = () => setExpanded(false);
  const protect = (action: () => void) => {
    close();
    if (authenticated) action(); else props.onOpenLogin();
  };
  const items = [
    { label: "首页", icon: LayoutGrid, active: true, onClick: close },
    { label: "项目", icon: FolderKanban, onClick: () => protect(props.onOpenProjects) },
    { label: "Skills", icon: Sparkles, onClick: () => { close(); props.onOpenSkills(); } },
    { label: "创作者挑战赛", icon: Trophy, onClick: () => protect(props.onOpenChallenge) },
  ];

  return <>
    <aside className={`hidden shrink-0 lg:sticky lg:top-0 lg:block lg:h-screen ${expanded ? "w-56" : "w-[68px]"}`} style={{ transition: "width 200ms ease-out" }}>
      <NavigationPanel expanded={expanded} items={items} onToggle={() => setExpanded((value) => !value)} onCreate={() => protect(props.onOpenCreate)} onHelp={() => document.getElementById("footer")?.scrollIntoView({ behavior: "smooth" })} />
    </aside>
    <header className="fixed inset-x-0 top-0 z-[200] flex h-[50px] items-center justify-between border-b border-white/[0.08] bg-[#171717] px-3 text-white lg:hidden">
      <button type="button" aria-label={expanded ? "关闭导航" : "打开导航"} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)} className="grid size-9 place-items-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">{expanded ? <X className="size-4" /> : <Menu className="size-4" />}</button>
      <StudioBrand compact />
      {authenticated ? <button type="button" onClick={() => protect(props.onOpenProjects)} aria-label="打开项目" className="grid size-9 place-items-center rounded-lg bg-white/10 text-xs font-semibold hover:bg-white/15">{(props.user?.displayName || props.user?.email || "U").slice(0, 1).toUpperCase()}</button> : <button type="button" onClick={props.onOpenLogin} aria-label="登录" className="grid size-9 place-items-center rounded-lg bg-white text-[#171717]"><LogIn className="size-4" /></button>}
    </header>
    {expanded ? <div className="fixed inset-0 z-[190] bg-black/55 lg:hidden" onClick={close}>
      <div className="h-full w-56 border-r border-white/[0.08] bg-[#171717] px-4 pb-4 pt-[58px]" onClick={(event) => event.stopPropagation()}>
        <NavigationLinks expanded items={items} />
        {authenticated ? <button type="button" onClick={() => { close(); props.onLogout(); }} className="mt-4 flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-white/55 hover:bg-white/[0.07] hover:text-white"><LogOut className="size-4" />退出登录</button> : null}
      </div>
    </div> : null}
  </>;
}

export function PortalTopbar({ authReady, user, onOpenLogin, onOpenCreate, onOpenPublish, onLogout }: Pick<PortalNavigationProps, "authReady" | "user" | "onOpenLogin" | "onOpenCreate" | "onOpenPublish" | "onLogout">) {
  return <header className="sticky top-0 z-[180] hidden h-[50px] items-center justify-end border-b border-white/[0.08] bg-[#171717] px-3 text-white lg:flex">
    <div className="flex items-center gap-2">
      <button type="button" onClick={onOpenCreate} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#a8e6c1] px-3 text-xs font-semibold text-[#141414] transition-[background-color,transform] duration-150 hover:bg-[#bff0d1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.97]"><Plus className="size-3.5" />创建画布</button>
      {authReady && user ? <>
        <button type="button" onClick={onOpenPublish} className="h-8 rounded-lg px-2.5 text-xs text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white">发布作品</button>
        <button type="button" onClick={onLogout} aria-label="退出登录" className="grid size-8 place-items-center rounded-full bg-white/10 text-xs font-semibold hover:bg-white/15">{(user.displayName || user.email || "U").slice(0, 1).toUpperCase()}</button>
      </> : <button type="button" onClick={onOpenLogin} className="h-8 rounded-lg bg-white px-3 text-xs font-semibold text-[#171717] transition-[background-color,transform] duration-150 hover:bg-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.97]">登录 / 注册</button>}
    </div>
  </header>;
}

function NavigationPanel({ expanded, items, onToggle, onCreate, onHelp }: { expanded: boolean; items: Array<{ label: string; icon: typeof LayoutGrid; active?: boolean; onClick: () => void }>; onToggle: () => void; onCreate: () => void; onHelp: () => void }) {
  return <div className="flex h-full w-full flex-col gap-3 border-r border-white/[0.08] bg-[#171717] pb-4 text-white">
    <div className="relative h-[50px] shrink-0"><button type="button" aria-label={expanded ? "收起侧边栏" : "展开侧边栏"} onClick={onToggle} className="group absolute left-4 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-white/75 hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">{expanded ? <X className="size-4" /> : <StudioBrand compact />}</button>{expanded ? <div className="pointer-events-none absolute left-[60px] top-1/2 -translate-y-1/2"><StudioBrand /></div> : null}</div>
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-4"><button type="button" onClick={onCreate} className="flex h-9 w-full items-center gap-2 rounded-lg bg-[#a8e6c1] px-2 text-sm font-semibold text-[#141414] hover:bg-[#bff0d1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"><span className="grid size-5 shrink-0 place-items-center text-lg leading-none">+</span>{expanded ? <span className="truncate">新建项目</span> : null}</button><NavigationLinks expanded items={items} /></div>
    <button type="button" onClick={onHelp} className="mx-4 flex h-9 shrink-0 items-center gap-2 rounded-lg px-2 text-left text-sm text-white/55 hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"><span className="grid size-5 shrink-0 place-items-center"><CircleHelp className="size-4" /></span>{expanded ? <span>帮助</span> : null}</button>
  </div>;
}

function NavigationLinks({ expanded, items }: { expanded: boolean; items: Array<{ label: string; icon: typeof LayoutGrid; active?: boolean; onClick: () => void }> }) {
  return <nav className="flex shrink-0 flex-col gap-0.5" aria-label="工作台导航">{items.map(({ label, icon: Icon, active, onClick }) => <button key={label} type="button" aria-label={label} aria-current={active ? "page" : undefined} onClick={onClick} className={`group flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${active ? "bg-white/[0.12] text-white" : "text-white/55 hover:bg-white/[0.07] hover:text-white"}`}><span className="grid size-5 shrink-0 place-items-center"><Icon className="size-4" strokeWidth={1.7} /></span>{expanded ? <span className="truncate">{label}</span> : null}</button>)}</nav>;
}

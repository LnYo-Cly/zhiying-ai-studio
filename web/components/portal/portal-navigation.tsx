"use client";

import { useState } from "react";
import { Blocks, CircleHelp, FolderKanban, LayoutGrid, LogIn, Menu, Plus, X } from "lucide-react";
import type { AuthUser } from "@/lib/auth/auth-client";
import { StudioBrand } from "@/components/studio/studio-brand";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type PortalNavigationProps = {
  authReady: boolean;
  user: AuthUser | null;
  onOpenLogin: () => void;
  onOpenCreate: () => void;
  onOpenProjects: () => void;
  onOpenSkills: () => void;
  onOpenPublish: () => void;
  onLogout: () => void;
};

export function PortalNavigation(props: PortalNavigationProps) {
  const [expanded, setExpanded] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const authenticated = Boolean(props.authReady && props.user);
  const close = () => { setExpanded(false); setMobileOpen(false); };
  const protect = (action: () => void) => {
    close();
    if (authenticated) action(); else props.onOpenLogin();
  };
  const items = [
    { label: "首页", icon: LayoutGrid, active: true, onClick: close },
    { label: "项目", icon: FolderKanban, onClick: () => protect(props.onOpenProjects) },
    { label: "Skills", icon: Blocks, onClick: () => { close(); props.onOpenSkills(); } },
  ];

  return <>
    <aside className={`hidden shrink-0 lg:sticky lg:top-0 lg:block lg:h-screen ${expanded ? "w-56" : "w-[68px]"}`} style={{ transition: "width 200ms ease-out" }}>
      <NavigationPanel expanded={expanded} items={items} onToggle={() => setExpanded((value) => !value)} onHelp={() => document.getElementById("footer")?.scrollIntoView({ behavior: "smooth" })} />
    </aside>
    <header className="fixed inset-x-0 top-0 z-[200] flex h-[50px] items-center justify-between border-b border-white/[0.08] bg-[#171717] px-3 text-white lg:hidden">
      <button type="button" aria-label="打开导航" onClick={() => setMobileOpen(true)} className="grid size-9 place-items-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"><Menu className="size-4" /></button>
      <StudioBrand compact />
      {authenticated && props.user ? <AccountMenu user={props.user} onOpenProjects={props.onOpenProjects} onOpenPublish={props.onOpenPublish} onLogout={props.onLogout} /> : <button type="button" onClick={props.onOpenLogin} aria-label="登录" className="grid size-9 place-items-center rounded-lg bg-white text-[#171717]"><LogIn className="size-4" /></button>}
    </header>
    <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
      <SheetContent side="left" showCloseButton={false} className="w-72 gap-0 border-r border-white/[0.08] bg-[#171717] p-0 text-white sm:max-w-[18rem]">
        <SheetHeader className="flex h-[50px] flex-row items-center border-b border-white/[0.08] px-4">
          <SheetTitle className="text-white"><StudioBrand /></SheetTitle>
        </SheetHeader>
        <nav className="flex flex-col gap-0.5 p-3" aria-label="工作台导航">
          {items.map(({ label, icon: Icon, active, onClick }) => <button key={label} type="button" aria-label={label} aria-current={active ? "page" : undefined} onClick={onClick} className={`flex h-10 w-full items-center gap-2 rounded-lg px-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${active ? "bg-white/[0.12] text-white" : "text-white/70 hover:bg-white/[0.07] hover:text-white"}`}><Icon className="size-4 shrink-0" strokeWidth={1.7} /><span className="truncate">{label}</span></button>)}
        </nav>
      </SheetContent>
    </Sheet>
  </>;
}

export function PortalTopbar({ authReady, user, onOpenLogin, onOpenCreate, onOpenProjects, onOpenPublish, onLogout }: Pick<PortalNavigationProps, "authReady" | "user" | "onOpenLogin" | "onOpenCreate" | "onOpenProjects" | "onOpenPublish" | "onLogout">) {
  return <header className="sticky top-0 z-[180] hidden h-[50px] items-center justify-end border-b border-white/[0.08] bg-[#171717] px-3 text-white lg:flex">
    <div className="flex items-center gap-2">
      <button type="button" onClick={onOpenCreate} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--brand)] px-3 text-xs font-semibold text-[var(--brand-foreground)] transition-[background-color,transform] duration-150 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.97]"><Plus className="size-3.5" />创建画布</button>
      {authReady && user ? <AccountMenu user={user} onOpenProjects={onOpenProjects} onOpenPublish={onOpenPublish} onLogout={onLogout} /> : <button type="button" onClick={onOpenLogin} className="h-8 rounded-lg bg-white px-3 text-xs font-semibold text-[#171717] transition-[background-color,transform] duration-150 hover:bg-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.97]">登录 / 注册</button>}
    </div>
  </header>;
}

function AccountMenu({ user, onOpenProjects, onOpenPublish, onLogout }: { user: AuthUser; onOpenProjects: () => void; onOpenPublish: () => void; onLogout: () => void }) {
  const initial = (user.displayName || user.email || "U").slice(0, 1).toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" aria-label="账号菜单" className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/70" />}>
        <Avatar className="size-8 bg-white/10">
          <AvatarFallback className="bg-white/10 text-xs font-semibold text-white">{initial}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        {user.email ? <DropdownMenuLabel className="truncate font-normal text-white/50">{user.email}</DropdownMenuLabel> : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onOpenProjects}>项目</DropdownMenuItem>
        <DropdownMenuItem onClick={onOpenPublish}>发布作品</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onLogout}>退出登录</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NavigationPanel({ expanded, items, onToggle, onHelp }: { expanded: boolean; items: Array<{ label: string; icon: typeof LayoutGrid; active?: boolean; onClick: () => void }>; onToggle: () => void; onHelp: () => void }) {
  return <div className="flex h-full w-full flex-col gap-3 border-r border-white/[0.08] bg-[#171717] pb-4 text-white">
    <div className="relative h-[50px] shrink-0"><button type="button" aria-label={expanded ? "收起侧边栏" : "展开侧边栏"} onClick={onToggle} className="group absolute left-4 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-white/75 hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">{expanded ? <X className="size-4" /> : <StudioBrand compact />}</button>{expanded ? <div className="pointer-events-none absolute left-[60px] top-1/2 -translate-y-1/2"><StudioBrand /></div> : null}</div>
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-4"><NavigationLinks expanded items={items} /></div>
    <button type="button" onClick={onHelp} className="mx-4 flex h-9 shrink-0 items-center gap-2 rounded-lg px-2 text-left text-sm text-white/55 hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"><span className="grid size-5 shrink-0 place-items-center"><CircleHelp className="size-4" /></span>{expanded ? <span>帮助</span> : null}</button>
  </div>;
}

function NavigationLinks({ expanded, items }: { expanded: boolean; items: Array<{ label: string; icon: typeof LayoutGrid; active?: boolean; onClick: () => void }> }) {
  return <nav className="flex shrink-0 flex-col gap-0.5" aria-label="工作台导航">{items.map(({ label, icon: Icon, active, onClick }) => <button key={label} type="button" aria-label={label} aria-current={active ? "page" : undefined} onClick={onClick} className={`group flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${active ? "bg-white/[0.12] text-white" : "text-white/55 hover:bg-white/[0.07] hover:text-white"}`}><span className="grid size-5 shrink-0 place-items-center"><Icon className="size-4" strokeWidth={1.7} /></span>{expanded ? <span className="truncate">{label}</span> : null}</button>)}</nav>;
}

"use client";

import { useRouter } from "next/navigation";
import { Blocks, CircleHelp, FolderKanban, LayoutGrid, LogIn, Plus, Settings } from "lucide-react";
import type { AuthUser } from "@/lib/auth/auth-client";
import { StudioBrand } from "@/components/studio/studio-brand";
import { ThemeSwitcher } from "@/components/studio/theme-switcher";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarRail, SidebarTrigger } from "@/components/ui/sidebar";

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

export function PortalSidebar({ onOpenCreate, onOpenProjects, onOpenSkills }: Pick<PortalNavigationProps, "authReady" | "user" | "onOpenLogin" | "onOpenCreate" | "onOpenProjects" | "onOpenSkills">) {
  // 登录关卡由父级 gate() 统一处理（记录待执行动作 + 当前页弹窗）；此处再挡一层会丢掉待执行动作。
  const items = [
    { label: "首页", icon: LayoutGrid, active: true, onClick: () => undefined },
    { label: "项目", icon: FolderKanban, onClick: onOpenProjects },
    { label: "Skills", icon: Blocks, onClick: onOpenSkills },
  ];
  return (
    <Sidebar collapsible="icon" aria-label="工作台导航">
      <SidebarHeader>
        <div className="flex h-12 items-center justify-center overflow-hidden px-2"><StudioBrand compact /></div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="创建画布" onClick={onOpenCreate} className="mb-2 bg-[var(--brand)] font-semibold text-[var(--brand-foreground)] hover:bg-[var(--brand)] hover:brightness-110 active:brightness-95"><Plus /><span>创建画布</span></SidebarMenuButton>
              </SidebarMenuItem>
              {items.map(({ label, icon: Icon, active, onClick }) => (
                <SidebarMenuItem key={label}>
                  <SidebarMenuButton tooltip={label} isActive={active} onClick={onClick}><Icon /><span>{label}</span></SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="帮助" onClick={() => document.getElementById("footer")?.scrollIntoView({ behavior: "smooth" })}><CircleHelp /><span>帮助</span></SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

export function PortalMobileHeader({ authReady, user, onOpenLogin, onOpenProjects, onOpenPublish, onLogout }: Omit<PortalNavigationProps, "onOpenCreate" | "onOpenSkills">) {
  const authenticated = Boolean(authReady && user);
  return <header className="sticky top-0 z-30 flex h-[50px] shrink-0 items-center justify-between border-b border-line-soft bg-surface-app px-3 text-ink md:hidden">
    <SidebarTrigger className="size-11 text-ink-soft hover:bg-surface-hover hover:text-ink" aria-label="打开导航" />
    <StudioBrand compact />
    <div className="flex items-center gap-1">
      <ThemeSwitcher />
      {authenticated && user ? <AccountMenu user={user} onOpenProjects={onOpenProjects} onOpenPublish={onOpenPublish} onLogout={onLogout} /> : <button type="button" onClick={onOpenLogin} aria-label="登录" className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground"><LogIn className="size-3.5" /><span>登录</span></button>}
    </div>
  </header>;
}

// md 起（侧栏出现档）即渲染顶栏：<768 移动头、≥768 侧栏+顶栏——768-1023 不再失去登录/账号入口。
export function PortalTopbar({ authReady, user, onOpenLogin, onOpenProjects, onOpenPublish, onLogout }: Omit<PortalNavigationProps, "onOpenSkills" | "onOpenCreate">) {
  return <header className="sticky top-0 z-30 hidden h-[50px] shrink-0 items-center gap-2 border-b border-line-soft bg-surface-app px-3 text-ink md:flex">
    <SidebarTrigger className="text-ink-soft hover:bg-surface-hover hover:text-ink" aria-label="切换侧边栏" />
    <div className="ml-auto flex items-center gap-1.5">
      <ThemeSwitcher />
      {authReady && user ? <AccountMenu user={user} onOpenProjects={onOpenProjects} onOpenPublish={onOpenPublish} onLogout={onLogout} /> : <button type="button" onClick={onOpenLogin} className="h-8 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-[background-color,transform] duration-150 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.97]">登录 / 注册</button>}
    </div>
  </header>;
}

function AccountMenu({ user, onOpenProjects, onOpenPublish, onLogout }: { user: AuthUser; onOpenProjects: () => void; onOpenPublish: () => void; onLogout: () => void }) {
  const router = useRouter();
  const initial = (user.displayName || user.email || "U").slice(0, 1).toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" aria-label="账号菜单" className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-line-strong" />}>
        <Avatar className="size-11 bg-surface-hover md:size-8">
          <AvatarFallback className="bg-surface-hover text-xs font-semibold text-ink">{initial}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuGroup>
          {user.email ? <DropdownMenuLabel className="truncate font-normal text-ink-floor">{user.email}</DropdownMenuLabel> : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onOpenProjects}>项目</DropdownMenuItem>
          <DropdownMenuItem onClick={onOpenPublish}>发布作品</DropdownMenuItem>
          <DropdownMenuItem onClick={() => router.push("/settings")}><Settings className="size-4" />设置</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={onLogout}>退出登录</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from "lucide-react";

import { ensureSession, logout, type AuthUser } from "@/lib/auth/auth-client";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { AdminCommandPalette } from "./command-palette";
import { ADMIN_NAV_GROUPS, ADMIN_NAV_ITEMS, type AdminNavItem } from "./admin-nav";

const ADMIN_ROLES = new Set(["admin", "staff"]);
const COLLAPSE_KEY = "zhiying.admin.sidebar.collapsed";
const GO_PREFIX_MS = 800;

const NAV_LABELS: Record<string, string> = Object.fromEntries(
  ADMIN_NAV_ITEMS.map((item) => [item.href, item.label]),
);

function usePageTitle(pathname: string) {
  if (NAV_LABELS[pathname]) return NAV_LABELS[pathname];
  const prefix = ADMIN_NAV_ITEMS.filter((i) => i.href !== "/admin").find(
    (i) => pathname === i.href || pathname.startsWith(`${i.href}/`),
  );
  return prefix?.label ?? "管理台";
}

function isActive(item: AdminNavItem, pathname: string) {
  return item.href === "/admin"
    ? pathname === "/admin"
    : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function Breadcrumb({ pathname }: { pathname: string }) {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length <= 1) return null;
  let acc = "";
  return (
    <nav aria-label="breadcrumb" className="hidden items-center gap-1 text-[11px] text-muted-foreground sm:flex">
      {segments.map((segment, index) => {
        acc += `/${segment}`;
        const isLast = index === segments.length - 1;
        const href = acc;
        const label =
          NAV_LABELS[href] ??
          (segment === "admin" ? "管理台" : segment.replace(/[-_]/g, " "));
        return (
          <span key={href} className="flex items-center gap-1">
            {index > 0 ? <ChevronRight className="size-3 opacity-60" /> : null}
            {isLast ? (
              <span className="font-medium text-foreground">{label}</span>
            ) : (
              <Link href={href} className="transition-colors hover:text-foreground">
                {label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

function NavItem({
  item,
  pathname,
  collapsed,
  onNavigate,
}: {
  item: AdminNavItem;
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const active = isActive(item, pathname);
  const Icon = item.icon;
  const link = (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-label={collapsed ? item.label : undefined}
      className={`flex h-7 items-center gap-2 rounded-md px-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ${
        active
          ? "bg-accent/60 text-foreground"
          : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
      } ${collapsed ? "justify-center px-0" : ""}`}
    >
      <Icon className="size-4 shrink-0" />
      {!collapsed ? <span className="truncate">{item.label}</span> : null}
    </Link>
  );
  if (!collapsed) return link;
  return (
    <Tooltip>
      <TooltipTrigger render={link} />
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
}

function NavList({
  pathname,
  onNavigate,
  collapsed,
}: {
  pathname: string;
  onNavigate?: () => void;
  collapsed?: boolean;
}) {
  return (
    <nav className={`flex-1 space-y-3 overflow-y-auto ${collapsed ? "px-1.5 py-2" : "p-2"}`}>
      {ADMIN_NAV_GROUPS.map((group, gi) => (
        <div key={group.label} className="space-y-0.5">
          {collapsed ? (
            gi > 0 ? <div className="mx-1 mb-1 border-t border-border/60" /> : null
          ) : (
            <div className="px-2 pb-0.5 pt-1 text-[11px] font-medium uppercase tracking-widest text-muted-foreground/70">
              {group.label}
            </div>
          )}
          {group.items.map((item) => (
            <NavItem
              key={item.href}
              item={item}
              pathname={pathname}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      ))}
    </nav>
  );
}

// 客户端外壳：cookie 门控在 app/admin/layout.tsx 服务端完成；这里只负责
// 角色校验（需要 /me）和后台 UI。
export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState<AuthUser | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const pageTitle = usePageTitle(pathname);
  const goArmed = useRef(false);
  const goTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  // ⌘K / Ctrl+K 开命令面板；g+字母 跳区块（输入域与弹层打开时不抢键）。
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (document.querySelector('[data-slot="dialog-content"], [data-slot="sheet-content"]')) {
        goArmed.current = false;
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() === "g") {
        goArmed.current = true;
        if (goTimer.current) clearTimeout(goTimer.current);
        goTimer.current = setTimeout(() => {
          goArmed.current = false;
        }, GO_PREFIX_MS);
        return;
      }
      if (!goArmed.current) return;
      goArmed.current = false;
      if (goTimer.current) clearTimeout(goTimer.current);
      const item = ADMIN_NAV_ITEMS.find((i) => i.key === event.key.toLowerCase());
      if (item) {
        event.preventDefault();
        router.push(item.href);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (goTimer.current) clearTimeout(goTimer.current);
    };
  }, [router]);

  // ponytail: validate once on mount; admin-internal navigations don't need re-validation
  useEffect(() => {
    let cancelled = false;
    ensureSession()
      .then((user) => {
        if (cancelled) return;
        if (!user) {
          router.replace(`/login?returnTo=${encodeURIComponent(pathname || "/admin")}`);
          return;
        }
        if (!user.roles.some((r) => ADMIN_ROLES.has(r))) {
          router.replace("/");
          return;
        }
        setAccount(user);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          router.replace(`/login?returnTo=${encodeURIComponent(pathname || "/admin")}`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  if (!ready || !account) {
    return (
      <main className="grid min-h-dvh place-items-center bg-background text-foreground">
        <div className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
          正在验证管理权限…
        </div>
      </main>
    );
  }

  const role = account.roles.find((r) => ADMIN_ROLES.has(r)) ?? account.roles[0] ?? "user";
  const initial = (account.displayName || account.email || "?").slice(0, 1).toUpperCase();

  return (
    <TooltipProvider>
      <div className="flex min-h-dvh bg-background text-foreground">
        <aside
          className={`sticky top-0 hidden h-screen flex-col border-r border-border/60 bg-background transition-[width] duration-150 lg:flex ${
            collapsed ? "w-12" : "w-52"
          }`}
        >
          <div
            className={`flex h-11 items-center gap-2 border-b border-border/60 ${
              collapsed ? "justify-center px-1.5" : "px-3"
            }`}
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-foreground text-[11px] font-semibold text-background">
              管
            </span>
            {!collapsed ? (
              <span className="truncate text-sm font-semibold">知影管理台</span>
            ) : null}
          </div>
          <NavList pathname={pathname} collapsed={collapsed} />
          <div className={`space-y-0.5 border-t border-border/60 ${collapsed ? "p-1.5" : "p-2"}`}>
            {collapsed ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      onClick={() => setCollapsed(false)}
                      aria-label="展开侧栏"
                      className="flex h-7 w-full items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    />
                  }
                >
                  <PanelLeftOpen className="size-4" />
                </TooltipTrigger>
                <TooltipContent side="right">展开侧栏</TooltipContent>
              </Tooltip>
            ) : (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                aria-label="折叠侧栏"
              >
                <PanelLeftClose className="size-4" />
                折叠侧栏
              </button>
            )}
            {collapsed ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Link
                      href="/"
                      aria-label="返回前台"
                      className="flex h-7 w-full items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    />
                  }
                >
                  <ChevronLeft className="size-4" />
                </TooltipTrigger>
                <TooltipContent side="right">返回前台</TooltipContent>
              </Tooltip>
            ) : (
              <Link
                href="/"
                className="flex h-7 items-center gap-2 rounded-md px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <ChevronLeft className="size-4" />
                返回前台
              </Link>
            )}
          </div>
        </aside>

        <div className="flex w-full min-w-0 flex-col">
          <header className="sticky top-0 z-40 flex h-11 items-center gap-3 border-b border-border/60 bg-background/95 px-3 backdrop-blur lg:px-4">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger
                render={
                  <button
                    type="button"
                    className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring lg:hidden"
                    aria-label="打开导航"
                  />
                }
              >
                <Menu className="size-4" />
              </SheetTrigger>
              <SheetContent
                side="left"
                className="flex w-64 flex-col border-border/60 bg-background p-0 text-foreground"
              >
                <SheetHeader className="flex h-11 flex-row items-center gap-2 border-b border-border/60 px-3">
                  <span className="grid size-6 place-items-center rounded-md bg-foreground text-[11px] font-semibold text-background">
                    管
                  </span>
                  <SheetTitle className="text-sm font-semibold text-foreground">
                    知影管理台
                  </SheetTitle>
                </SheetHeader>
                <NavList pathname={pathname} onNavigate={() => setMobileOpen(false)} />
                <div className="mt-auto border-t border-border/60 p-2">
                  <Link
                    href="/"
                    onClick={() => setMobileOpen(false)}
                    className="flex h-7 items-center gap-2 rounded-md px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                  >
                    <ChevronLeft className="size-4 shrink-0" />
                    返回前台
                  </Link>
                </div>
              </SheetContent>
            </Sheet>

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-semibold text-foreground">{pageTitle}</h1>
              <Breadcrumb pathname={pathname} />
            </div>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden h-7 items-center gap-2 rounded-md border border-border/60 bg-muted/40 px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:flex"
              aria-label="打开命令面板"
            >
              <Search className="size-3.5" />
              搜索 / 跳转
              <kbd className="rounded border border-border/60 bg-background px-1 text-[10px] leading-4">
                ⌘K
              </kbd>
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    className="flex items-center gap-2 rounded-md py-1 pl-1 pr-2 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    aria-label="账户菜单"
                  />
                }
              >
                <Avatar className="size-6">
                  <AvatarFallback className="bg-muted text-[11px] font-semibold text-foreground">
                    {initial}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden max-w-[160px] truncate text-xs font-medium text-foreground sm:block">
                  {account.email}
                </span>
                <Badge variant="outline" className="text-[11px] text-muted-foreground">
                  {role}
                </Badge>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="truncate text-xs text-muted-foreground">
                    {account.email}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    className="cursor-pointer text-xs"
                    onClick={handleLogout}
                  >
                    <LogOut className="mr-2 size-3.5" /> 登出
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </header>

          <main className="flex-1 overflow-auto">{children}</main>
        </div>

        <AdminCommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      </div>
    </TooltipProvider>
  );
}

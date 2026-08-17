"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Boxes,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  CreditCard,
  FileCheck2,
  Gauge,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Megaphone,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Route,
  ScrollText,
  Server,
  Settings2,
  Shield,
  Sparkles,
  Users,
  Wallet,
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

const ADMIN_ROLES = new Set(["admin", "staff"]);
const COLLAPSE_KEY = "zhiying.admin.sidebar.collapsed";

const NAV_GROUPS = [
  {
    label: "概览",
    items: [
      { href: "/admin", label: "概览", icon: LayoutDashboard },
    ],
  },
  {
    label: "业务",
    items: [
      { href: "/admin/users", label: "用户", icon: Users },
      { href: "/admin/plans", label: "订阅套餐", icon: CreditCard },
      { href: "/admin/recharge", label: "充值/订单", icon: Wallet },
      { href: "/admin/announcements", label: "公告", icon: Megaphone },
      { href: "/admin/publications", label: "发布审核", icon: FileCheck2 },
    ],
  },
  {
    label: "平台",
    items: [
      { href: "/admin/providers", label: "Provider", icon: Server },
      { href: "/admin/models", label: "可用模型", icon: Boxes },
      { href: "/admin/skills", label: "Skills", icon: Sparkles },
      { href: "/admin/generation-tasks", label: "生成任务", icon: Clapperboard },
      { href: "/admin/permissions", label: "权限", icon: Shield },
      { href: "/admin/config", label: "功能开关", icon: Settings2 },
    ],
  },
  {
    label: "可观测",
    items: [
      { href: "/admin/logs", label: "审计日志", icon: ScrollText },
      { href: "/admin/system", label: "系统监控", icon: Gauge },
      { href: "/admin/requests", label: "请求日志", icon: Activity },
      { href: "/admin/agent-traces", label: "Agent Trace", icon: Route },
      { href: "/admin/usage", label: "用量监控", icon: BarChart3 },
    ],
  },
] as const satisfies ReadonlyArray<{
  label: string;
  items: ReadonlyArray<{ href: string; label: string; icon: typeof LayoutDashboard }>;
}>;

const NAV_ITEMS: ReadonlyArray<{ href: string; label: string; icon: typeof LayoutDashboard }> =
  NAV_GROUPS.flatMap((group) => [...group.items]);

const NAV_LABELS: Record<string, string> = Object.fromEntries(
  NAV_ITEMS.map((item) => [item.href, item.label]),
);

function usePageTitle(pathname: string) {
  if (NAV_LABELS[pathname]) return NAV_LABELS[pathname];
  const prefix = NAV_ITEMS.filter((i) => i.href !== "/admin").find(
    (i) => pathname === i.href || pathname.startsWith(`${i.href}/`),
  );
  return prefix?.label ?? "管理台";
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
              <span className="font-bold text-foreground">{label}</span>
            ) : (
              <Link href={href} className="transition hover:text-foreground">
                {label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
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
    <nav className="flex-1 space-y-3 overflow-y-auto p-2">
      {NAV_GROUPS.map((group) => (
        <div key={group.label} className="space-y-1">
          {!collapsed ? (
            <div className="px-3 pb-0.5 pt-1 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground/70">
              {group.label}
            </div>
          ) : null}
          {group.items.map((item) => {
            const active =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                onClick={onNavigate}
                className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:bg-card hover:text-foreground"
                } ${collapsed ? "justify-center px-2" : ""}`}
              >
                <Icon className="size-3.5 shrink-0" />
                {!collapsed ? <span className="truncate">{item.label}</span> : null}
              </Link>
            );
          })}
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
  const pageTitle = usePageTitle(pathname);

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
      <main className="dark grid min-h-dvh place-items-center bg-background text-foreground">
        <div className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
          正在验证管理权限…
        </div>
      </main>
    );
  }

  const role = account.roles.find((r) => ADMIN_ROLES.has(r)) ?? account.roles[0] ?? "user";
  const initial = (account.displayName || account.email || "?").slice(0, 1).toUpperCase();

  return (
    <div className="dark flex min-h-dvh bg-background text-foreground">
      <aside
        className={`sticky top-0 hidden h-screen flex-col border-r border-border bg-background transition-[width] duration-200 lg:flex ${
          collapsed ? "w-14" : "w-56"
        }`}
      >
        <div className={`flex h-14 items-center gap-2 border-b border-border ${collapsed ? "justify-center px-2" : "px-4"}`}>
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-foreground text-xs font-black text-background">
            管
          </span>
          {!collapsed ? <span className="truncate text-sm font-black">知影管理台</span> : null}
        </div>
        <NavList pathname={pathname} collapsed={collapsed} />
        <div className="space-y-1 border-t border-border p-2">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-xs font-bold text-muted-foreground transition hover:bg-card hover:text-foreground ${
              collapsed ? "justify-center px-2" : ""
            }`}
            aria-label={collapsed ? "展开侧栏" : "折叠侧栏"}
          >
            {collapsed ? <PanelLeftOpen className="size-3.5" /> : <PanelLeftClose className="size-3.5" />}
            {!collapsed ? "折叠侧栏" : null}
          </button>
          <Link
            href="/"
            className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-bold text-muted-foreground transition hover:bg-card hover:text-foreground ${
              collapsed ? "justify-center px-2" : ""
            }`}
            title={collapsed ? "返回前台" : undefined}
          >
            <ChevronLeft className="size-3.5" />
            {!collapsed ? "返回前台" : null}
          </Link>
        </div>
      </aside>

      <div className="flex w-full min-w-0 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger
              render={
                <button
                  type="button"
                  className="grid size-8 place-items-center rounded-md text-muted-foreground transition hover:bg-card hover:text-foreground lg:hidden"
                  aria-label="打开导航"
                />
              }
            >
              <Menu className="size-4" />
            </SheetTrigger>
            <SheetContent side="left" className="flex w-64 flex-col border-border bg-background p-0 text-foreground">
              <SheetHeader className="flex h-14 flex-row items-center gap-2 border-b border-border px-4">
                <span className="grid size-7 place-items-center rounded-md bg-foreground text-xs font-black text-background">
                  管
                </span>
                <SheetTitle className="text-sm font-black text-foreground">知影管理台</SheetTitle>
              </SheetHeader>
              <NavList pathname={pathname} onNavigate={() => setMobileOpen(false)} />
              <div className="mt-auto border-t border-border p-2">
                <Link href="/" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-bold text-muted-foreground transition hover:bg-card hover:text-foreground">
                  <ChevronLeft className="size-3.5 shrink-0" />
                  返回前台
                </Link>
              </div>
            </SheetContent>
          </Sheet>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-black tracking-[-0.02em] text-foreground">{pageTitle}</h1>
            <Breadcrumb pathname={pathname} />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-md py-1 pl-1 pr-2 transition hover:bg-card"
                  aria-label="账户菜单"
                />
              }
            >
              <Avatar className="size-7">
                <AvatarFallback className="bg-muted text-[10px] font-black text-foreground">
                  {initial}
                </AvatarFallback>
              </Avatar>
              <span className="hidden max-w-[160px] truncate text-xs font-bold text-foreground sm:block">
                {account.email}
              </span>
              <Badge variant="outline" className="border-input text-[10px] text-muted-foreground">
                {role}
              </Badge>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="truncate text-xs text-muted-foreground">{account.email}</DropdownMenuLabel>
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
    </div>
  );
}

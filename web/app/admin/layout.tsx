"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Boxes,
  CreditCard,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Megaphone,
  Menu,
  Server,
  Shield,
  Users,
} from "lucide-react";

import { ensureSession, logout, type AuthUser } from "@/lib/auth/auth-client";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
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

const NAV_ITEMS = [
  { href: "/admin", label: "概览", icon: LayoutDashboard },
  { href: "/admin/providers", label: "Provider", icon: Server },
  { href: "/admin/models", label: "可用模型", icon: Boxes },
  { href: "/admin/plans", label: "订阅套餐", icon: CreditCard },
  { href: "/admin/permissions", label: "权限", icon: Shield },
  { href: "/admin/users", label: "用户积分", icon: Users },
  { href: "/admin/announcements", label: "公告", icon: Megaphone },
] as const;

function usePageTitle(pathname: string) {
  const exact = NAV_ITEMS.find((i) => i.href === pathname);
  if (exact) return exact.label;
  const prefix = NAV_ITEMS.filter((i) => i.href !== "/admin").find((i) => pathname.startsWith(i.href + "/") || pathname === i.href);
  return prefix?.label ?? "管理台";
}

function NavList({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="flex-1 space-y-1 p-2">
      {NAV_ITEMS.map((item) => {
        const active = pathname === item.href;
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-bold transition ${
              active ? "bg-[#25272b] text-white" : "text-[#858a93] hover:bg-[#202225] hover:text-[#c7cad0]"
            }`}
          >
            <Icon className="size-3.5" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState<AuthUser | null>(null);
  const pageTitle = usePageTitle(pathname);

  useEffect(() => {
    let cancelled = false;
    ensureSession()
      .then((user) => {
        if (cancelled) return;
        if (!user) { router.replace(`/login?returnTo=${encodeURIComponent(pathname || "/admin")}`); return; }
        if (!user.roles.some((r) => ADMIN_ROLES.has(r))) { router.replace("/"); return; }
        setAccount(user);
        setReady(true);
      })
      .catch(() => { if (!cancelled) router.replace(`/login?returnTo=${encodeURIComponent(pathname || "/admin")}`); });
    return () => { cancelled = true; };
  }, [pathname, router]);

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  if (!ready || !account) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#18191b] text-[#f1f1f2]">
        <div className="inline-flex items-center gap-2 text-sm font-bold text-[#858a93]">
          <LoaderCircle className="size-4 animate-spin" />
          正在验证管理权限…
        </div>
      </main>
    );
  }

  const role = account.roles.find((r) => ADMIN_ROLES.has(r)) ?? account.roles[0] ?? "user";
  const initial = (account.displayName || account.email || "?").slice(0, 1).toUpperCase();

  return (
    <div className="flex min-h-screen bg-[#18191b] text-[#f1f1f2]">
      {/* Desktop sidebar — single source of navigation */}
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-[#2a2c30] lg:flex">
        <div className="flex h-14 items-center gap-2 border-b border-[#2a2c30] px-4">
          <span className="grid size-7 place-items-center rounded-md bg-[#f1f1f2] text-[#18191b] text-xs font-black">管</span>
          <span className="text-sm font-black">知影管理台</span>
        </div>
        <NavList pathname={pathname} />
        <div className="border-t border-[#2a2c30] p-2">
          <Link href="/" className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-bold text-[#858a93] transition hover:bg-[#202225] hover:text-[#c7cad0]">
            <span>←</span> 返回前台
          </Link>
        </div>
      </aside>

      {/* Content column: topbar + main */}
      <div className="flex w-full min-w-0 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-[#2a2c30] bg-[#18191b]/95 px-4 backdrop-blur">
          {/* Mobile drawer trigger */}
          <Sheet>
            <SheetTrigger render={<button type="button" className="grid size-8 place-items-center rounded-md text-[#858a93] transition hover:bg-[#202225] hover:text-white lg:hidden" aria-label="打开导航" />}>
              <Menu className="size-4" />
            </SheetTrigger>
            <SheetContent side="left" className="flex w-64 flex-col border-[#2a2c30] bg-[#18191b] p-0 text-[#f1f1f2]">
              <SheetHeader className="flex h-14 flex-row items-center gap-2 border-b border-[#2a2c30] px-4">
                <span className="grid size-7 place-items-center rounded-md bg-[#f1f1f2] text-[#18191b] text-xs font-black">管</span>
                <SheetTitle className="text-sm font-black text-[#f1f1f2]">知影管理台</SheetTitle>
              </SheetHeader>
              <NavList pathname={pathname} />
            </SheetContent>
          </Sheet>

          {/* Page title (context: where am I) */}
          <h1 className="truncate text-sm font-black tracking-[-0.02em] text-[#f1f1f2]">{pageTitle}</h1>

          {/* User identity + actions (right) */}
          <div className="ml-auto flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger render={<button type="button" className="flex items-center gap-2 rounded-md py-1 pl-1 pr-2 transition hover:bg-[#202225]" aria-label="账户菜单" />}>
                <Avatar className="size-7">
                  <AvatarFallback className="bg-[#25272b] text-[10px] font-black text-[#c7cad0]">{initial}</AvatarFallback>
                </Avatar>
                <span className="hidden max-w-[160px] truncate text-xs font-bold text-[#c7cad0] sm:block">{account.email}</span>
                <Badge variant="outline" className="border-[#3a3d44] text-[10px] text-[#9ca0a8]">{role}</Badge>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 border-[#2a2c30] bg-[#1c1e21] text-[#e0e1e4]">
                <DropdownMenuLabel className="truncate text-xs text-[#9ca0a8]">{account.email}</DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-[#2a2c30]" />
                <DropdownMenuItem render={<Link href="/" />} className="cursor-pointer text-xs focus:bg-[#25272b]">
                  <LogOut className="mr-2 size-3.5 rotate-180" /> 返回前台
                </DropdownMenuItem>
                <DropdownMenuItem className="cursor-pointer text-xs text-[#e8a09a] focus:bg-[#2a1512]" onClick={handleLogout}>
                  <LogOut className="mr-2 size-3.5" /> 登出
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 overflow-auto">{children}</main>
      </div>
    </div>
  );
}

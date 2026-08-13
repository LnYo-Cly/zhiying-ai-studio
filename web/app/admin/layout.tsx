"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Boxes,
  CreditCard,
  LayoutDashboard,
  LoaderCircle,
  Megaphone,
  Server,
  Settings,
  Shield,
  Users,
} from "lucide-react";

import { ensureSession } from "@/lib/auth/auth-client";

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

export default function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    ensureSession()
      .then((user) => {
        if (cancelled) return;
        if (!user) {
          router.replace(
            `/login?returnTo=${encodeURIComponent(pathname || "/admin")}`,
          );
          return;
        }
        const hasRole = user.roles.some((r) => ADMIN_ROLES.has(r));
        if (!hasRole) {
          router.replace("/");
          return;
        }
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        router.replace(
          `/login?returnTo=${encodeURIComponent(pathname || "/admin")}`,
        );
      });
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  if (!ready) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#18191b] text-[#f1f1f2]">
        <div className="inline-flex items-center gap-2 text-sm font-bold text-[#858a93]">
          <LoaderCircle className="size-4 animate-spin" />
          正在验证管理权限…
        </div>
      </main>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#18191b] text-[#f1f1f2]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-[#2a2c30] lg:flex">
        <div className="flex h-12 items-center gap-2 border-b border-[#2a2c30] px-4">
          <span className="grid size-7 place-items-center rounded-md bg-[#f1f1f2] text-[#18191b]">
            <Settings className="size-3.5" />
          </span>
          <span className="text-xs font-black">管理台</span>
        </div>
        <nav className="flex-1 space-y-1 p-2">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-[#25272b] text-white"
                    : "text-[#858a93] hover:bg-[#202225] hover:text-[#c7cad0]"
                }`}
              >
                <Icon className="size-3.5" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-[#2a2c30] p-2">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-bold text-[#858a93] transition hover:bg-[#202225] hover:text-[#c7cad0]"
          >
            <span className="text-[#858a93]">←</span>
            返回首页
          </Link>
        </div>
      </aside>

      {/* Mobile + content */}
      <div className="flex w-full flex-col">
        <header className="flex h-12 items-center gap-2 border-b border-[#2a2c30] px-4 lg:hidden">
          <span className="grid size-7 place-items-center rounded-md bg-[#f1f1f2] text-[#18191b]">
            <Settings className="size-3.5" />
          </span>
          <span className="text-xs font-black">管理台</span>
        </header>
        <nav className="flex gap-1 overflow-x-auto border-b border-[#2a2c30] px-3 py-2 lg:hidden">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-bold transition ${
                  active
                    ? "bg-[#25272b] text-white"
                    : "text-[#858a93] hover:bg-[#202225] hover:text-[#c7cad0]"
                }`}
              >
                <Icon className="size-3" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <main className="flex-1 overflow-auto">{children}</main>
      </div>
    </div>
  );
}

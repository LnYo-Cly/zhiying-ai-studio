"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";

import { ensureSession, type AuthUser } from "@/lib/auth/auth-client";

export function RequireAuth({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    ensureSession()
      .then((current) => {
        if (cancelled) return;
        if (!current) {
          router.replace(`/login?returnTo=${encodeURIComponent(returnToWithSearch(pathname))}`);
          return;
        }
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        router.replace(`/login?returnTo=${encodeURIComponent(returnToWithSearch(pathname))}`);
      });
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  if (!ready) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f3f0eb] text-[#555a60]">
        <div className="inline-flex items-center gap-2 text-sm font-bold">
          <LoaderCircle className="size-4 animate-spin" />
          正在确认登录态…
        </div>
      </main>
    );
  }

  return <>{children}</>;
}

export function useOptionalAuthUser() {
  const [user, setUser] = useState<AuthUser | null>(null);
  useEffect(() => {
    ensureSession().then(setUser).catch(() => setUser(null));
  }, []);
  return user;
}

// returnTo 必须带上当前 query，否则会话过期/分享链接进 /canvas?prompt=.. 时
// 登录后丢失全部 canvas 启动参数。
function returnToWithSearch(pathname: string) {
  if (!pathname || pathname === "/login") return "/";
  const search = typeof window !== "undefined" ? window.location.search : "";
  return search ? `${pathname}${search}` : pathname;
}

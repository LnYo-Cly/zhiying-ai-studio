"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";

import { ensureSession, getStoredUser, type AuthUser } from "@/lib/auth/auth-client";

export function RequireAuth({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // 乐观渲染：本地已缓存用户则立即放行（api 层自带 401→refresh 自愈），
    // 后台核验仅在确认无会话时才踢回登录；只有完全无本地会话才走确认页+网络核验。
    if (getStoredUser()) {
      setReady(true);
      ensureSession()
        .then((current) => { if (!cancelled && !current) router.replace(loginHref(pathname)); })
        .catch(() => { if (!cancelled) router.replace(loginHref(pathname)); });
      return () => { cancelled = true; };
    }
    ensureSession()
      .then((current) => {
        if (cancelled) return;
        if (current) setReady(true);
        else router.replace(loginHref(pathname));
      })
      .catch(() => {
        if (!cancelled) router.replace(loginHref(pathname));
      });
    return () => { cancelled = true; };
  }, [pathname, router]);

  if (!ready) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#141414] text-white/60">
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
function loginHref(pathname: string) {
  if (!pathname || pathname === "/login") return "/login";
  const search = typeof window !== "undefined" ? window.location.search : "";
  return `/login?returnTo=${encodeURIComponent(search ? `${pathname}${search}` : pathname)}`;
}

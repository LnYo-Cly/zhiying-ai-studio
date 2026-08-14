"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { ensureSession, getStoredUser, type AuthUser } from "@/lib/auth/auth-client";

// canvas/admin 的门控已迁移到服务端布局（读 zhiying_rt cookie），客户端
// RequireAuth 门控已删除；这里只保留非门控场景的当前用户 Hook。

// 首帧前播种（客户端用 layout effect 防登录态闪断；SSR 侧退化为普通 effect，不产生水合错配）。
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * 只读会话用户：乐观播种 + 后台校准。
 * 刷新后内存 access token 已清（cookie 架构），但 sessionStorage 的用户档案缓存可同步读，
 * 首帧直接渲染已登录外观，消除 Flash of Logged-Out Content；随后 ensureSession 校准，
 * 一致则不触发重渲染，cookie 已死则降级回匿名态。
 */
export function useOptionalAuthUser() {
  const [user, setUser] = useState<AuthUser | null>(null);
  useBeforePaint(() => {
    const cached = getStoredUser();
    if (cached) setUser(cached);
  }, []);
  useEffect(() => {
    let cancelled = false;
    ensureSession()
      .then((current) => {
        if (cancelled) return;
        setUser((previous) => previous?.userId === current?.userId ? previous : current);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      });
    return () => { cancelled = true; };
  }, []);
  return user;
}

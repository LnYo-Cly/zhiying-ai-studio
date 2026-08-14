"use client";

import { useEffect, useState } from "react";

import { ensureSession, type AuthUser } from "@/lib/auth/auth-client";

// canvas/admin 的门控已迁移到服务端布局（读 zhiying_rt cookie），客户端
// RequireAuth 门控已删除；这里只保留非门控场景的当前用户 Hook。
export function useOptionalAuthUser() {
  const [user, setUser] = useState<AuthUser | null>(null);
  useEffect(() => {
    ensureSession().then(setUser).catch(() => setUser(null));
  }, []);
  return user;
}

import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AdminShell } from "./_components/admin-shell";

// 服务端 cookie 门控：zhiying_rt 缺失直接回登录页；角色校验仍在客户端
// AdminShell 里通过 /me 完成（v1 不在 RSC 里代理 auth 请求）。
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  if (!cookieStore.get("zhiying_rt")) {
    redirect("/login?returnTo=%2Fadmin");
  }
  return <AdminShell>{children}</AdminShell>;
}

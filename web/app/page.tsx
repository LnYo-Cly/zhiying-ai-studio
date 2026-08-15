import { cookies } from "next/headers";
import { PortalPage } from "@/components/portal/portal-page";
import type { AuthUser } from "@/lib/auth/auth-client";

// SSR 首帧注入已登录用户：读后端在登录/刷新时写入的 zhiying_u 快照 cookie（HttpOnly、
// 仅 userId/email/displayName/roles，无凭据），让服务端直出的 HTML 就是已登录外观，
// 消除刷新时"已登录 → 空态 → 恢复"的闪断（Flash of Logged-Out Content）。
export default async function PortalRoute() {
  const cookieStore = await cookies();
  const snapshot = cookieStore.get("zhiying_u")?.value;
  return <PortalPage initialUser={parseUserSnapshot(snapshot)} />;
}

function parseUserSnapshot(value: string | undefined): AuthUser | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(value)) as AuthUser;
    return parsed.userId && parsed.email ? parsed : null;
  } catch {
    return null;
  }
}

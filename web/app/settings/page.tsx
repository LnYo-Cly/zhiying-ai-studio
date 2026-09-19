import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { SettingsPage } from "@/components/settings/settings-page";

// 与 admin 同一套 cookie 门控：无 zhiying_rt 直接回登录页
export default async function Page(): Promise<ReactNode> {
  const cookieStore = await cookies();
  if (!cookieStore.get("zhiying_rt")) {
    redirect("/login?returnTo=%2Fsettings");
  }
  return <SettingsPage />;
}

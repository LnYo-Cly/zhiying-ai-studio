import { api } from "@/lib/auth/auth-client";

/** 项目分享链接（P2）：owner 开启/关闭；持链者兑换为 viewer 成员。 */

export async function enableProjectShare(projectId: string): Promise<string> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/share`, { method: "POST", body: {} });
  const raw = value as { token?: unknown };
  if (typeof raw.token !== "string" || !raw.token) throw new Error("分享开启失败");
  return raw.token;
}

export async function disableProjectShare(projectId: string): Promise<void> {
  await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/share`, { method: "DELETE" });
}

export async function redeemProjectShare(projectId: string, token: string): Promise<void> {
  await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/share/redeem`, { method: "POST", body: { token } });
}

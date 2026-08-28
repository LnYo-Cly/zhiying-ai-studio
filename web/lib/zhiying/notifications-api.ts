import { api } from "@/lib/auth/auth-client";

/** 站内通知（P2 协作礼仪）：被邀请/被移除/生成完成。 */

export type AppNotification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  projectId: string | null;
  read: boolean;
  createdAt: string;
};

export async function listNotifications(): Promise<AppNotification[]> {
  const value = await api<unknown>("/api/v1/notifications");
  const raw = value as { notifications?: unknown };
  if (!Array.isArray(raw.notifications)) return [];
  return raw.notifications.map(parseNotification);
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await api<unknown>(`/api/v1/notifications/${encodeURIComponent(notificationId)}/read`, { method: "POST", body: {} });
}

export async function markAllNotificationsRead(): Promise<void> {
  await api<unknown>("/api/v1/notifications/read-all", { method: "POST", body: {} });
}

function parseNotification(value: unknown): AppNotification {
  const raw = value as Record<string, unknown>;
  return {
    id: typeof raw.id === "string" ? raw.id : "",
    type: typeof raw.type === "string" ? raw.type : "",
    title: typeof raw.title === "string" ? raw.title : "",
    body: typeof raw.body === "string" ? raw.body : null,
    projectId: typeof raw.projectId === "string" ? raw.projectId : null,
    read: raw.read === true,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
  };
}

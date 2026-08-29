"use client";

import { useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { listNotifications, markAllNotificationsRead, markNotificationRead, type AppNotification } from "@/lib/zhiying/notifications-api";

/** 通知铃铛（P2）：未读数徽标 + 最近 30 条；点击条目即已读，全部已读一键。 */
export function NotificationBell() {
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [open, setOpen] = useState(false);

  const reload = () => {
    listNotifications().then(setItems).catch(() => setItems(null));
  };
  useEffect(() => {
    reload();
    const timer = window.setInterval(reload, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!open) return;
    reload();
  }, [open]);

  const unread = items?.filter((item) => !item.read).length ?? 0;

  const readOne = async (id: string) => {
    setItems((current) => current?.map((item) => item.id === id ? { ...item, read: true } : item) ?? current);
    await markNotificationRead(id).catch(() => undefined);
  };
  const readAll = async () => {
    setItems((current) => current?.map((item) => ({ ...item, read: true })) ?? current);
    await markAllNotificationsRead().catch(() => undefined);
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="relative grid size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
            aria-label={unread > 0 ? `通知（${unread} 条未读）` : "通知"}
            title="通知"
          />
        }
      >
        <Bell className="size-4" />
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-accent-danger px-1 text-[9px] font-black text-white" data-notification-badge>
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <div className="flex items-center justify-between px-3 py-2">
          <span className="text-xs font-bold text-ink">通知</span>
          {unread > 0 ? (
            <Button type="button" size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-[10px]" onClick={() => void readAll()}>
              <CheckCheck className="size-3" /> 全部已读
            </Button>
          ) : null}
        </div>
        <DropdownMenuSeparator className="my-0" />
        {items === null ? (
          <DropdownMenuLabel className="px-3 py-3 text-xs text-ink-floor">加载失败或暂无通知</DropdownMenuLabel>
        ) : items.length === 0 ? (
          <DropdownMenuLabel className="px-3 py-3 text-xs text-ink-floor">暂无通知</DropdownMenuLabel>
        ) : (
          <div className="max-h-80 overflow-y-auto" data-notification-list>
            {items.map((item) => (
              <DropdownMenuItem key={item.id} className="flex-col items-start gap-0.5 px-3 py-2" onClick={() => { if (!item.read) void readOne(item.id); }}>
                <span className={`line-clamp-1 text-xs ${item.read ? "text-ink-muted" : "font-bold text-ink"}`}>
                  {item.read ? "" : "● "}{item.title}
                </span>
                {item.body ? <span className="line-clamp-2 text-[10px] leading-4 text-ink-floor">{item.body}</span> : null}
                <span className="text-[9px] text-ink-floor/70">{formatTime(item.createdAt)}</span>
              </DropdownMenuItem>
            ))}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return date.toLocaleDateString("zh-CN");
}

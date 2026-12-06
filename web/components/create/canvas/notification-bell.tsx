"use client";

import { useEffect, useState } from "react";
import { Bell, CheckCheck, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { markAllNotificationsRead, markNotificationRead } from "@/lib/zhiying/notifications-api";
import { COMPLETION_SOUND_PREF_KEY, useNotificationAlerts } from "../hooks/use-notification-alerts";

/** 通知铃铛（P2/E2）：未读数徽标 + 最近 30 条；新未读弹提醒，点击条目即已读，全部已读一键。 */
export function NotificationBell() {
  const { items, reload } = useNotificationAlerts();
  const [open, setOpen] = useState(false);
  const [completionSoundOn, setCompletionSoundOn] = useState(
    () => typeof window !== "undefined" && window.localStorage.getItem(COMPLETION_SOUND_PREF_KEY) === "1",
  );

  useEffect(() => {
    if (!open) return;
    reload();
  }, [open, reload]);

  const unread = items?.filter((item) => !item.read).length ?? 0;

  const readOne = async (id: string) => {
    await markNotificationRead(id).catch(() => undefined);
    reload();
  };
  const readAll = async () => {
    await markAllNotificationsRead().catch(() => undefined);
    reload();
  };
  const toggleCompletionSound = () => {
    const next = !completionSoundOn;
    setCompletionSoundOn(next);
    window.localStorage.setItem(COMPLETION_SOUND_PREF_KEY, next ? "1" : "0");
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
          <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-accent-danger px-1 text-[11px] font-bold leading-4 tabular-nums text-white" data-notification-badge>
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <span className="text-xs font-bold text-ink">通知</span>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-notification-sound-toggle
              aria-pressed={completionSoundOn}
              title="完成提示音"
              onClick={toggleCompletionSound}
              className={`flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] transition-colors ${completionSoundOn ? "bg-surface-hover text-ink" : "text-ink-floor hover:bg-surface-hover hover:text-ink-muted"}`}
            >
              {completionSoundOn ? <Volume2 className="size-3" /> : <VolumeX className="size-3" />}
              完成提示音
            </button>
            {unread > 0 ? (
              <Button type="button" size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-[11px]" onClick={() => void readAll()}>
                <CheckCheck className="size-3" /> 全部已读
              </Button>
            ) : null}
          </div>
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
                <span className={`flex max-w-full items-center gap-1.5 text-xs ${item.read ? "text-ink-muted" : "font-bold text-ink"}`}>
                  {item.read ? null : <span className="inline-block size-1.5 shrink-0 rounded-full bg-accent-info" aria-hidden="true" />}
                  <span className="truncate">{item.title}</span>
                </span>
                {item.body ? <span className="line-clamp-2 text-[11px] leading-4 text-ink-floor">{item.body}</span> : null}
                <span className="text-[11px] text-ink-floor/70">{formatTime(item.createdAt)}</span>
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

"use client";

import { useEffect, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import type { PortalAction, PortalAnnouncement as PortalAnnouncementData } from "./portal-api";

function splitCountdown(ms: number): { days: number; hours: number; minutes: number; seconds: number } | null {
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return {
    days: Math.floor(ms / 86_400_000),
    hours: Math.floor((ms % 86_400_000) / 3_600_000),
    minutes: Math.floor((ms % 3_600_000) / 60_000),
    seconds: Math.floor((ms % 60_000) / 1_000),
  };
}

export function PortalAnnouncement({
  announcement,
  onAction,
}: {
  announcement?: PortalAnnouncementData;
  onAction: (action: PortalAction) => void;
}) {
  const [visible, setVisible] = useState(true);
  // ponytail: remaining starts null so SSR and first client paint match (no hydration mismatch); real value set in effect.
  const [remaining, setRemaining] = useState<number | null>(null);

  const endsAt = announcement?.expiresAt ? new Date(announcement.expiresAt).getTime() : NaN;

  useEffect(() => {
    if (!Number.isFinite(endsAt)) return;
    const tick = () => {
      const r = endsAt - Date.now();
      setRemaining(r);
      return r > 0;
    };
    if (!tick()) return; // already ended → render "活动已结束", no interval needed
    const id = setInterval(() => {
      if (!tick()) clearInterval(id); // stop tick at ≤0
    }, 1000);
    return () => clearInterval(id);
  }, [endsAt]);

  if (!announcement || !visible) return null;

  const parts = splitCountdown(remaining ?? NaN);
  const ended = remaining !== null && remaining <= 0;

  return (
    <aside className="relative z-50 border-b border-line-soft bg-surface-panel text-ink-soft" aria-label="首页公告">
      <div className="mx-auto flex min-h-[44px] max-w-[1440px] items-center justify-center gap-x-2 px-12 py-2 text-center text-[12px] font-semibold leading-5 sm:min-h-[52px] sm:text-[14px]">
        <span className="hidden rounded-full bg-[#ffd76f]/15 px-2.5 py-0.5 text-[11px] font-black tracking-wide text-[#ffd76f] sm:inline-flex">{announcement.label}</span>
        <span className="text-balance">{announcement.body}</span>
        {Number.isFinite(endsAt) && ended ? (
          <span className="inline-flex items-center rounded-full bg-[#ffd76f]/15 px-2.5 py-0.5 text-[11px] font-black text-[#ffd76f]">活动已结束</span>
        ) : parts ? (
          <span className="inline-flex items-center rounded-full bg-[#ffd76f]/15 px-2.5 py-0.5 text-[11px] font-black tabular-nums tracking-wide text-[#ffd76f]">
            {parts.days > 0 ? `${parts.days}天 ` : ""}{parts.hours}时 {parts.minutes}分 {parts.seconds}秒
          </span>
        ) : null}
        {announcement.action ? <button type="button" onClick={() => onAction(announcement.action!)} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1 text-[11px] font-black text-primary-foreground transition-[background-color,transform] duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96]">立即开始<ArrowRight className="size-3" aria-hidden="true" /></button> : null}
      </div>
      {announcement.dismissible ? <button type="button" onClick={() => setVisible(false)} aria-label="关闭公告" className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-ink-floor transition-[background-color,color,transform] duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96] sm:right-4"><X className="size-4" aria-hidden="true" /></button> : null}
    </aside>
  );
}

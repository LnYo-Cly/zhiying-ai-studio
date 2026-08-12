"use client";

import { useState } from "react";
import { ArrowRight, X } from "lucide-react";
import type { PortalAction, PortalAnnouncement as PortalAnnouncementData } from "./portal-api";

export function PortalAnnouncement({
  announcement,
  onAction,
}: {
  announcement?: PortalAnnouncementData;
  onAction: (action: PortalAction) => void;
}) {
  const [visible, setVisible] = useState(true);

  if (!announcement || !visible) return null;

  return (
    <aside className="relative z-50 border-b border-[#8f641a]/20 bg-[#f6d994] text-[#241a08]" aria-label="首页公告">
      <div className="mx-auto flex min-h-[44px] max-w-[1440px] items-center justify-center gap-x-2 px-12 py-2 text-center text-[12px] font-semibold leading-5 sm:min-h-[52px] sm:text-[14px]">
        <span className="hidden rounded-full bg-[#2a1d09] px-2.5 py-0.5 text-[11px] font-black tracking-wide text-[#ffd76f] sm:inline-flex">{announcement.label}</span>
        <span className="text-balance">{announcement.body}</span>
        {announcement.action ? <button type="button" onClick={() => onAction(announcement.action!)} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f05a24] px-3 py-1 text-[11px] font-black text-white transition-[background-color,transform] duration-150 hover:bg-[#d94817] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#241a08]/60 active:scale-[0.96]">立即开始<ArrowRight className="size-3" aria-hidden="true" /></button> : null}
      </div>
      {announcement.dismissible ? <button type="button" onClick={() => setVisible(false)} aria-label="关闭公告" className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-[#5c471d]/70 transition-[background-color,color,transform] duration-150 hover:bg-black/[0.06] hover:text-[#241a08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#241a08]/60 active:scale-[0.96] sm:right-4"><X className="size-4" aria-hidden="true" /></button> : null}
    </aside>
  );
}

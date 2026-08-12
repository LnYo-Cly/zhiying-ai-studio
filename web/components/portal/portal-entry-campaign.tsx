"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { PortalAction, PortalEntryCampaign } from "./portal-api";
import { MediaPlaceholder } from "./media-placeholder";
import { useDialogFocus } from "./portal-dialogs";

const dismissedKey = "zhiying:portal-entry-campaign:dismissed";

export function PortalEntryCampaignModal({ campaign, onAction }: { campaign?: PortalEntryCampaign; onAction: (action: PortalAction) => void }) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const dialogRef = useDialogFocus<HTMLElement>(Boolean(open && campaign), close, campaign?.dismissible !== false);

  useEffect(() => {
    if (!campaign || campaign.slides.length === 0) return;
    setOpen(window.sessionStorage.getItem(dismissedKey) !== campaign.id);
  }, [campaign]);

  if (!campaign || campaign.slides.length === 0 || !open) return null;
  const slide = campaign.slides[index % campaign.slides.length];
  function close() {
    if (!campaign?.dismissible) return;
    if (campaign.dismissible) window.sessionStorage.setItem(dismissedKey, campaign.id);
    setOpen(false);
  }

  return <div className="fixed inset-0 z-[500] grid place-items-center bg-black/75 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (campaign.dismissible && event.target === event.currentTarget) close(); }}>
    <section ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={campaign.title} className="relative w-full max-w-[900px] overflow-hidden rounded-3xl border border-white/10 bg-[#1a1a1a] text-white shadow-[0_24px_70px_rgba(0,0,0,.55)]">
      {campaign.dismissible ? <button type="button" aria-label="关闭活动" onClick={close} className="absolute right-3 top-3 z-10 grid size-9 place-items-center rounded-xl bg-black/30 text-white/65 transition-[background-color,color,transform] duration-150 hover:bg-black/55 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.96]"><X className="size-4" /></button> : null}
      <div className="grid md:grid-cols-[1.35fr_0.65fr]">
        <div className="aspect-[16/9] min-h-[220px] bg-[#242424]"><MediaPlaceholder assetId={slide.imageAssetId ?? slide.videoAssetId} deliveryUrl={slide.deliveryUrl} mediaKind={slide.videoAssetId ? "video" : "image"} label={slide.title} className="p-5" /></div>
        <div className="flex min-h-[220px] flex-col justify-between gap-6 p-6 sm:p-8"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/40">{campaign.title}</p><h2 className="mt-3 text-xl font-semibold leading-7">{slide.title}</h2>{slide.description ? <p className="mt-3 text-sm leading-6 text-white/55">{slide.description}</p> : null}</div>{slide.action ? <button type="button" onClick={() => { close(); onAction(slide.action!); }} className="inline-flex h-10 items-center justify-center rounded-xl bg-white px-4 text-sm font-semibold text-[#171717] transition-[background-color,transform] duration-150 hover:bg-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.96]">查看详情</button> : null}</div>
      </div>
      {campaign.slides.length > 1 ? <div className="flex items-center justify-between border-t border-white/[0.08] px-5 py-3"><button type="button" aria-label="上一条活动" onClick={() => setIndex((current) => (current - 1 + campaign.slides.length) % campaign.slides.length)} className="grid size-8 place-items-center rounded-lg text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white"><ChevronLeft className="size-4" /></button><div className="flex items-center gap-1.5">{campaign.slides.map((item, itemIndex) => <button key={item.id} type="button" aria-label={`第 ${itemIndex + 1} 条活动`} aria-current={itemIndex === index ? "true" : undefined} onClick={() => setIndex(itemIndex)} className={`h-1 rounded-full transition-[background-color,width] duration-300 ${itemIndex === index ? "w-6 bg-white" : "w-1.5 bg-white/30"}`} />)}</div><button type="button" aria-label="下一条活动" onClick={() => setIndex((current) => (current + 1) % campaign.slides.length)} className="grid size-8 place-items-center rounded-lg text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white"><ChevronRight className="size-4" /></button></div> : null}
    </section>
  </div>;
}

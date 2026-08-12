"use client";

import { ArrowUpRight, Plus } from "lucide-react";
import type { PortalAction, ShowcaseBanner } from "./portal-api";
import { AsyncStateCard, LoadingSkeleton } from "./async-state";
import { MediaPlaceholder } from "./media-placeholder";

export function PortalEntrySection({ state, banners, onAction, onCreateCanvas }: { state: "loading" | "ready" | "empty" | "error"; banners: ShowcaseBanner[]; onAction: (action: PortalAction) => void; onCreateCanvas: () => void }) {
  const cards = banners.slice(0, 4);
  return (
    <section aria-label="只需一张画布 连接你的多种创意想法" className="flex w-full flex-col gap-6">
      <div className="relative overflow-hidden rounded-3xl bg-[#1c1c1c] p-3 shadow-[0_16px_24px_-8px_rgba(0,0,0,.12)]">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(255,255,255,.05),transparent_38%)]" />
        <div className="relative z-[1] grid gap-4 lg:grid-cols-4">
          <div className="flex min-h-[160px] items-center px-5 py-4 lg:col-span-1 lg:pl-7">
            <div className="flex w-full flex-col items-start">
              <h1 className="m-0 flex flex-col gap-1.5 text-[20px] font-semibold leading-7 text-white">
                <span>只需一张画布</span>
                <span>连接你的多种创意想法</span>
              </h1>
              <button type="button" onClick={onCreateCanvas} className="mt-7 inline-flex h-12 min-w-36 items-center justify-center gap-1 rounded-xl bg-[#a8e6c1] px-4 text-[14px] font-medium leading-[22px] text-[#141414] transition-[background-color,transform] duration-150 hover:bg-[#bff0d1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.99]">
                <Plus className="size-[18px]" />
                新建画布创作
              </button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-3 lg:grid-cols-3">
            {state === "loading" ? Array.from({ length: 4 }, (_, index) => <LoadingSkeleton key={index} className="aspect-video rounded-2xl" />) : null}
            {state !== "loading" ? cards.map((banner) => <button key={banner.id} type="button" onClick={() => banner.action && onAction(banner.action)} className="group relative aspect-video min-w-0 overflow-hidden rounded-2xl bg-[#242424] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              <MediaPlaceholder assetId={banner.imageAssetId} deliveryUrl={banner.deliveryUrl} label={banner.title} className="p-3" />
              <span className="absolute inset-x-3 bottom-3 z-[1] flex min-w-0 items-end justify-between gap-3">
                <span className="min-w-0 truncate text-[14px] font-medium text-white">{banner.title}</span>
                <span className="grid size-7 shrink-0 place-items-center rounded-full border border-white/20 bg-[#a8e6c1] text-[#141414] opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"><ArrowUpRight className="size-4" /></span>
              </span>
            </button>) : null}
            {state === "error" ? <div className="sm:col-span-2 lg:col-span-3"><AsyncStateCard kind="error" title="入口内容暂时不可用" body="服务端没有返回可用的入口内容。" /></div> : null}
            {state !== "loading" && state !== "error" && cards.length === 0 ? (
              <div className="relative hidden overflow-hidden rounded-2xl bg-[#242424] sm:col-span-2 lg:col-span-3 lg:block">
                <div className="absolute inset-0 bg-[linear-gradient(120deg,rgba(168,230,193,0.10),transparent_45%),linear-gradient(300deg,rgba(94,234,212,0.06),transparent_55%)]" />
                <div className="relative z-[1] flex h-full min-h-[160px] flex-col justify-center gap-2 px-7">
                  <span className="text-xs font-bold text-white/50">知影 · 创作工作台</span>
                  <span className="max-w-md text-sm leading-6 text-white/70">一张画布连接你的多种创意想法：角色一致性、3D 导演台、智能剪辑、逐帧拉片，从灵感到成片的全链路工作台。</span>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

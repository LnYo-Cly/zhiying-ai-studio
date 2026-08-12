"use client";

import { Plus } from "lucide-react";
import type { PortalAction, ShowcaseBanner } from "./portal-api";
import { AsyncStateCard, LoadingSkeleton } from "./async-state";
import { PortalEntryCard } from "./portal-entry-card";
import { buildPortalEntryCards } from "./portal-entry-fixtures";
import { PortalFeatureRail } from "./portal-feature-rail";

export function PortalEntrySection({ state, banners, onAction, onCreateCanvas }: { state: "loading" | "ready" | "empty" | "error"; banners: ShowcaseBanner[]; onAction: (action: PortalAction) => void; onCreateCanvas: () => void }) {
  const cards = buildPortalEntryCards(banners);
  return (
    <section aria-label="只需一张画布 连接你的多种创意想法" className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="relative overflow-hidden rounded-3xl min-[768px]:bg-[#1c1c1c] min-[768px]:p-3">
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(255,255,255,.05),transparent_38%)]" />
          <div className="relative z-[1] flex flex-col gap-3 min-[768px]:grid min-[768px]:grid-cols-4 min-[768px]:gap-2">
            <div className="flex min-h-40 min-w-0 items-center min-[768px]:col-span-1 min-[768px]:h-full min-[768px]:min-h-0 min-[768px]:py-0 min-[768px]:pr-0 min-[768px]:pl-10">
              <div className="flex w-full flex-col items-start">
                <h2 className="m-0 flex flex-col gap-1.5 text-[20px] font-semibold leading-7 text-white">
                  <span>只需一张画布</span>
                  <span>连接你的多种创意想法</span>
                </h2>
                <button type="button" onClick={onCreateCanvas} className="mt-7 flex h-12 w-full items-center justify-center gap-0.5 rounded-xl bg-[var(--brand)] px-4 text-[14px] font-medium leading-[22px] text-[var(--brand-foreground)] transition-[background-color,transform] duration-150 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.99] min-[768px]:w-auto min-[768px]:min-w-36">
                  <Plus className="size-[18px]" />
                  新建画布创作
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 min-[768px]:col-span-3 min-[768px]:grid-cols-3 min-[768px]:gap-x-2 min-[768px]:gap-y-3">
              {state === "loading" ? Array.from({ length: 6 }, (_, index) => <LoadingSkeleton key={index} className="aspect-video rounded-[16px]" />) : null}
              {state !== "loading" ? cards.map((banner) => <PortalEntryCard key={banner.id} banner={banner} onAction={onAction} />) : null}
              {state === "error" ? <div className="col-span-2 min-[768px]:col-span-3"><AsyncStateCard kind="error" title="入口内容暂时不可用" body="服务端没有返回可用的入口内容。" /></div> : null}
              {state !== "loading" && state !== "error" && cards.length === 0 ? (
                <div className="relative hidden overflow-hidden rounded-[20px] bg-[#242424] min-[768px]:col-span-3 min-[768px]:block">
                  <div className="absolute inset-0 bg-[linear-gradient(120deg,rgba(9,202,245,0.10),transparent_45%),linear-gradient(300deg,rgba(94,234,212,0.06),transparent_55%)]" />
                  <div className="relative z-[1] flex h-full min-h-[160px] flex-col justify-center gap-2 px-7">
                    <span className="text-xs font-bold text-white/50">知影 · 创作工作台</span>
                    <span className="max-w-md text-sm leading-6 text-white/70">一张画布连接你的多种创意想法：角色一致性、3D 导演台、智能剪辑、逐帧拉片，从灵感到成片的全链路工作台。</span>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      <PortalFeatureRail state={state} banners={banners} onAction={onAction} />
    </section>
  );
}

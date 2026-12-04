"use client";

import { Plus } from "lucide-react";
import type { PortalAction, ShowcaseBanner } from "./portal-api";
import { AsyncStateCard, EntryCardSkeleton } from "./async-state";
import { PortalEntryCard } from "./portal-entry-card";
import { buildPortalEntryCards } from "./portal-entry-fixtures";

export function PortalEntrySection({ state, banners, onAction, onCreateCanvas }: { state: "loading" | "ready" | "empty" | "error"; banners: ShowcaseBanner[]; onAction: (action: PortalAction) => void; onCreateCanvas: () => void }) {
  const cards = buildPortalEntryCards(banners);
  return (
    <section aria-label="只需一张画布 连接你的多种创意想法" className="flex w-full flex-col gap-7">
      <div className="flex flex-col gap-5 border-b border-line-soft/75 pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="m-0 text-[26px] font-semibold leading-[1.2] tracking-[-0.03em] text-ink sm:text-[32px]">
            只需一张画布，连接你的多种创意想法
          </h1>
          <p className="mt-2 max-w-[62ch] text-[13px] leading-6 text-ink-muted sm:text-[14px]">
            角色一致性、3D 导演台、分镜试拍与多轨成片，在同一张无限画布无缝展开。
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateCanvas}
          className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--brand)] px-6 text-[14px] font-semibold leading-none text-[var(--brand-foreground)] transition-[filter,transform] duration-150 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.98] sm:w-auto"
        >
          <Plus className="size-[18px] shrink-0" />
          新建画布创作
        </button>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-x-5 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        {state === "loading" ? Array.from({ length: 6 }, (_, index) => <EntryCardSkeleton key={index} />) : null}
        {state !== "loading" ? cards.map((banner, index) => <PortalEntryCard key={banner.id} banner={banner} onAction={onAction} priority={index < 2} />) : null}
        {state === "error" ? <div className="sm:col-span-2 lg:col-span-3"><AsyncStateCard kind="error" title="入口内容暂时不可用" body="服务端没有返回可用的入口内容。" /></div> : null}
        {state !== "loading" && state !== "error" && cards.length === 0 ? (
          <div className="py-6 sm:col-span-2 lg:col-span-3">
            <span className="block max-w-lg text-sm leading-6 text-ink-muted">一张画布连接你的多种创意想法：角色一致性、3D-BOX、智能剪辑、逐帧拉片，从灵感到成片的全链路工作台。</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}

"use client";

import { Plus } from "lucide-react";
import type { PortalAction, ShowcaseBanner } from "./portal-api";
import { AsyncStateCard, EntryCardSkeleton } from "./async-state";
import { PortalEntryCard } from "./portal-entry-card";
import { buildPortalEntryCards } from "./portal-entry-fixtures";

export function PortalEntrySection({ state, banners, onAction, onCreateCanvas }: { state: "loading" | "ready" | "empty" | "error"; banners: ShowcaseBanner[]; onAction: (action: PortalAction) => void; onCreateCanvas: () => void }) {
  const cards = buildPortalEntryCards(banners);
  return (
    <section aria-label="只需一张画布 连接你的多种创意想法" className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="relative overflow-hidden rounded-3xl min-[768px]:border min-[768px]:border-line-soft min-[768px]:bg-surface-panel min-[768px]:p-3 min-[768px]:shadow-card">
          <div className="flex flex-col gap-3 min-[768px]:grid min-[768px]:grid-cols-4 min-[768px]:gap-2">
            <div className="flex min-h-40 min-w-0 items-center min-[768px]:col-span-1 min-[768px]:h-full min-[768px]:min-h-0 min-[768px]:py-0 min-[768px]:pr-0 min-[768px]:pl-8 lg:pl-10">
              <div className="flex w-full flex-col items-start">
                <span className="mb-3 inline-flex items-center rounded-full border border-line-soft bg-surface-card px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
                  节点式 AI 影视工作台
                </span>
                <h1 className="m-0 flex flex-col gap-1 text-[20px] font-semibold leading-7 tracking-[-0.015em] text-ink lg:text-[22px] lg:leading-8">
                  <span>只需一张画布</span>
                  <span>连接你的多种创意想法</span>
                </h1>
                <button type="button" onClick={onCreateCanvas} className="mt-6 flex h-11 w-full items-center justify-center gap-1 rounded-xl bg-[var(--brand)] px-4 text-[14px] font-medium leading-[22px] text-[var(--brand-foreground)] shadow-sm transition-[background-color,filter,transform] duration-150 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.98] min-[768px]:w-auto min-[768px]:min-w-36">
                  <Plus className="size-[18px]" />
                  新建画布创作
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 min-[768px]:col-span-3 min-[768px]:grid-cols-3 min-[768px]:gap-x-2 min-[768px]:gap-y-3">
              {state === "loading" ? Array.from({ length: 6 }, (_, index) => <EntryCardSkeleton key={index} />) : null}
              {state !== "loading" ? cards.map((banner, index) => <PortalEntryCard key={banner.id} banner={banner} onAction={onAction} priority={index < 2} />) : null}
              {state === "error" ? <div className="col-span-2 min-[768px]:col-span-3"><AsyncStateCard kind="error" title="入口内容暂时不可用" body="服务端没有返回可用的入口内容。" /></div> : null}
              {state !== "loading" && state !== "error" && cards.length === 0 ? (
                <div className="relative hidden overflow-hidden rounded-[16px] bg-surface-deep min-[768px]:col-span-3 min-[768px]:block">
                  <div className="flex h-full min-h-[160px] flex-col justify-center gap-2 px-7">
                    <span className="text-xs font-bold text-ink-floor">知影 · 创作工作台</span>
                    <span className="max-w-md text-sm leading-6 text-ink-soft">一张画布连接你的多种创意想法：角色一致性、3D-BOX、智能剪辑、逐帧拉片，从灵感到成片的全链路工作台。</span>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

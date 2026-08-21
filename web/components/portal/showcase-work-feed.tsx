"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Eye, Heart, LoaderCircle, Search, Workflow } from "lucide-react";
import type { ShowcaseCategory, ShowcaseWorkCard } from "./portal-api";
import { memo } from "react";
import { MediaPlaceholder } from "./media-placeholder";
import { WorkCardSkeleton, AsyncStateCard } from "./async-state";
import { SectionHeading } from "./section-heading";

export function ShowcaseWorkFeed({
  state,
  works,
  categories,
  filter,
  onSearch,
  onLoadMore,
  onRetry,
  onProcess,
}: {
  state: "initial-loading" | "refreshing" | "appending" | "ready" | "empty" | "error" | "exhausted";
  works: ShowcaseWorkCard[];
  categories: ShowcaseCategory[];
  filter: { categoryId: string; query: string };
  onSearch: (categoryId: string, query: string) => void;
  onLoadMore: () => void;
  onRetry: () => void;
  onProcess: (work: ShowcaseWorkCard) => void;
}) {
  const [draftQuery, setDraftQuery] = useState(filter.query);
  useEffect(() => setDraftQuery(filter.query), [filter.query]);
  const pending = state === "refreshing";

  return <section id="works" className="cv-auto mt-16 scroll-mt-28"><SectionHeading eyebrow="公开作品" title="作品流" actionLabel={pending ? "正在刷新" : undefined} /><div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div className="flex min-w-0 gap-2 overflow-x-auto pb-1" role="group" aria-label="作品分类"><CategoryButton active={!filter.categoryId} label="全部" onClick={() => onSearch("", draftQuery)} />{categories.map((category) => <CategoryButton key={category.id} active={filter.categoryId === category.id} label={category.label} onClick={() => onSearch(category.id, draftQuery)} />)}</div><form onSubmit={(event: FormEvent) => { event.preventDefault(); onSearch(filter.categoryId, draftQuery.trim()); }} className="flex h-10 w-full shrink-0 items-center rounded-xl border border-white/10 bg-[#171b17] px-2 transition-[border-color,background-color] duration-150 focus-within:border-[var(--brand)]/45 lg:max-w-[280px]"><Search className="ml-1 size-4 shrink-0 text-white/55" aria-hidden="true" /><input value={draftQuery} onChange={(event) => setDraftQuery(event.target.value)} aria-label="搜索作品" placeholder="搜索作品" className="min-w-0 flex-1 bg-transparent px-2 text-sm text-white outline-none placeholder:text-white/50" /><button type="submit" aria-label="提交作品搜索" className="grid size-8 shrink-0 place-items-center rounded-md text-white/50 transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96]"><Search className="size-3.5" aria-hidden="true" /></button></form></div>{pending && works.length ? <div className="mt-3 inline-flex items-center gap-2 text-xs text-white/60" role="status"><LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />正在更新作品流…</div> : null}{works.length === 0 && (state === "initial-loading" || state === "refreshing") ? <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{Array.from({ length: 5 }, (_, index) => <WorkCardSkeleton key={index} />)}</div> : state === "error" && works.length === 0 ? <div className="mt-5"><AsyncStateCard kind="error" title="作品流加载失败" body="请求没有成功完成，已保留当前筛选条件。" onRetry={onRetry} /></div> : state === "empty" ? <div className="mt-5"><AsyncStateCard kind="empty" title="没有匹配作品" body={filter.query ? "换个关键词，或清空搜索后再试。" : "公开作品准备好后会显示在这里。"} /></div> : <><div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" role="list">{works.map((work) => <WorkCard key={work.id} work={work} onProcess={onProcess} />)}</div>{state === "error" ? <div className="mt-4"><AsyncStateCard kind="error" title="加载更多失败" body="当前作品保留不变，可以重试下一页。" onRetry={onRetry} /></div> : state === "ready" || state === "appending" ? <button type="button" onClick={onLoadMore} disabled={state === "appending"} className="mx-auto mt-6 flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-4 text-sm font-semibold text-white/70 transition-[background-color,color,transform] duration-150 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96] disabled:cursor-wait disabled:opacity-55">{state === "appending" ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : null}{state === "appending" ? "加载中…" : "加载更多"}</button> : <p className="mt-6 text-center text-xs text-white/55">已展示全部可见作品</p>}</>}</section>;
}

function CategoryButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={`min-h-9 shrink-0 rounded-[10px] px-3 text-sm transition-[background-color,color,box-shadow,transform] duration-150 ease-[cubic-bezier(0,0,0.2,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/70 active:scale-[0.96] ${active ? "bg-[var(--brand)]/15 text-[var(--brand)] ring-1 ring-inset ring-[var(--brand)]/30" : "text-white/55 hover:bg-white/[0.06] hover:text-white"}`}>{label}</button>;
}

// 按 id 记忆化：追加/刷新时旧卡不重渲染（onProcess 由 PortalPage useCallback 稳定）。
const WorkCard = memo(function WorkCard({ work, onProcess }: { work: ShowcaseWorkCard; onProcess: (work: ShowcaseWorkCard) => void }) {
  const metrics = [work.metrics.views != null ? <span key="views" className="inline-flex items-center gap-1"><Eye className="size-3" aria-hidden="true" />{formatCount(work.metrics.views)}</span> : null, work.metrics.likes != null ? <span key="likes" className="inline-flex items-center gap-1"><Heart className="size-3" aria-hidden="true" />{formatCount(work.metrics.likes)}</span> : null].filter(Boolean);
  return <article role="listitem" className="group overflow-hidden rounded-xl border border-white/[0.08] bg-surface-card transition-[background-color,border-color,transform,translate] duration-200 hover:-translate-y-0.5 hover:border-white/15 hover:bg-[#222]"><div className="relative aspect-[1.34] overflow-hidden"><MediaPlaceholder assetId={work.coverAssetId} deliveryUrl={work.deliveryUrl} label={work.title} className="transition-transform duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] group-hover:scale-[1.03]" /><span className="absolute right-2 top-2 rounded-md bg-black/50 px-2 py-1 text-[11px] font-semibold text-white/65">{workTypeLabel(work.workType)}</span><span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100" />{work.processAvailable ? <button type="button" onClick={() => onProcess(work)} title="查看创作过程" className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-lg bg-[var(--brand)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--brand-foreground)] transition-[opacity,transform,translate] duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] lg:translate-x-2 lg:opacity-0 lg:delay-150 lg:group-hover:translate-x-0 lg:group-hover:opacity-100 lg:group-focus-within:translate-x-0 lg:group-focus-within:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] active:scale-[0.96]"><Workflow className="size-3" aria-hidden="true" />查看创作过程</button> : null}</div><div className="p-3"><h3 className="truncate text-sm font-semibold text-white/85" title={work.title}>{work.title}</h3><p className="mt-1 truncate text-xs text-white/60">{work.authorDisplayName}</p><div className="mt-3 flex min-h-8 items-center gap-2 text-[11px] text-white/55"><span className="inline-flex min-w-0 items-center gap-2">{metrics.length ? metrics : <span>暂无数据</span>}</span></div></div></article>;
}, (prev, next) => prev.work.id === next.work.id && prev.onProcess === next.onProcess);

function workTypeLabel(type: ShowcaseWorkCard["workType"]) {
  return ({ canvas: "画布", "short-film": "短片", animation: "漫剧", advertising: "广告", other: "其他" })[type];
}

function formatCount(value: number) {
  return new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

"use client";

import { memo, useEffect, useState, type FormEvent } from "react";
import { Eye, Heart, LoaderCircle, Search, Sparkles, Workflow, X } from "lucide-react";
import type { ShowcaseCategory, ShowcaseWorkCard } from "./portal-api";
import { MediaPlaceholder } from "./media-placeholder";
import { AsyncStateCard, WorkCardSkeleton } from "./async-state";
import { SectionHeading } from "./section-heading";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";

export function ShowcaseWorkFeed({
  state,
  works,
  categories,
  filter,
  onSearch,
  onLoadMore,
  onRetry,
  onProcess,
  onRemix,
}: {
  state: "initial-loading" | "refreshing" | "appending" | "ready" | "empty" | "error" | "exhausted";
  works: ShowcaseWorkCard[];
  categories: ShowcaseCategory[];
  filter: { categoryId: string; query: string };
  onSearch: (categoryId: string, query: string) => void;
  onLoadMore: () => void;
  onRetry: () => void;
  onProcess: (work: ShowcaseWorkCard) => void;
  onRemix?: (work: ShowcaseWorkCard) => void;
}) {
  const [draftQuery, setDraftQuery] = useState(filter.query);
  useEffect(() => setDraftQuery(filter.query), [filter.query]);
  const pending = state === "refreshing";

  return (
    <section id="works" className="cv-auto scroll-mt-24">
      <SectionHeading eyebrow="灵感广场" title="公开作品" actionLabel={pending ? "正在刷新" : undefined} />
      <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 gap-1.5 overflow-x-auto pb-1" role="group" aria-label="作品分类">
          <CategoryButton active={!filter.categoryId} label="全部" onClick={() => onSearch("", draftQuery)} />
          {categories.map((category) => (
            <CategoryButton
              key={category.id}
              active={filter.categoryId === category.id}
              label={category.label}
              onClick={() => onSearch(category.id, draftQuery)}
            />
          ))}
        </div>
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            onSearch(filter.categoryId, draftQuery.trim());
          }}
          className="w-full shrink-0 lg:max-w-[290px]"
        >
          <InputGroup className="h-9 rounded-xl border-line-soft bg-surface-input px-2 transition-colors focus-within:border-[var(--brand)]/50">
            <InputGroupAddon align="inline-start" className="pointer-events-none">
              <Search className="size-3.5 text-ink-muted" aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              value={draftQuery}
              onChange={(event) => setDraftQuery(event.target.value)}
              aria-label="搜索作品"
              placeholder="搜索作品或题材灵感…"
              className="bg-transparent px-1.5 text-sm"
            />
            {draftQuery ? (
              <InputGroupButton
                type="button"
                size="icon-xs"
                aria-label="清空作品搜索"
                onClick={() => {
                  setDraftQuery("");
                  onSearch(filter.categoryId, "");
                }}
                className="text-ink-muted hover:text-ink"
              >
                <X className="size-3" aria-hidden="true" />
              </InputGroupButton>
            ) : null}
            <InputGroupButton type="submit" size="icon-xs" aria-label="提交作品搜索" className="text-ink-muted hover:text-ink">
              <Search className="size-3.5" aria-hidden="true" />
            </InputGroupButton>
          </InputGroup>
        </form>
      </div>

      {pending && works.length ? (
        <div className="mt-3 inline-flex items-center gap-2 text-xs text-ink-muted" role="status">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          正在更新作品流…
        </div>
      ) : null}

      {works.length === 0 && (state === "initial-loading" || state === "refreshing") ? (
        <div className="mt-5 grid grid-cols-2 gap-3.5 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, index) => (
            <WorkCardSkeleton key={index} />
          ))}
        </div>
      ) : state === "error" && works.length === 0 ? (
        <div className="mt-5">
          <AsyncStateCard kind="error" title="作品流加载失败" body="请求没有成功完成，已保留当前筛选条件。" onRetry={onRetry} />
        </div>
      ) : state === "empty" ? (
        <div className="mt-5">
          <AsyncStateCard kind="empty" title="没有匹配作品" body={filter.query ? "换个关键词，或清空搜索后再试。" : "公开作品准备好后会显示在这里。"} />
        </div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3.5 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" role="list">
            {works.map((work) => (
              <WorkCard key={work.id} work={work} onProcess={onProcess} onRemix={onRemix} />
            ))}
          </div>
          {state === "error" ? (
            <div className="mt-4">
              <AsyncStateCard kind="error" title="加载更多失败" body="当前作品保留不变，可以重试下一页。" onRetry={onRetry} />
            </div>
          ) : state === "ready" || state === "appending" ? (
            <div className="mt-6 flex justify-center">
              <Button
                type="button"
                variant="outline"
                disabled={state === "appending"}
                onClick={onLoadMore}
                className="min-h-10 rounded-xl border-line px-5 text-sm font-semibold text-ink-soft hover:bg-surface-hover hover:text-ink"
              >
                {state === "appending" ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : null}
                {state === "appending" ? "加载中…" : "加载更多"}
              </Button>
            </div>
          ) : (
            <p className="mt-6 text-center text-xs text-ink-floor">已展示全部可见作品</p>
          )}
        </>
      )}
    </section>
  );
}

function CategoryButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-8 shrink-0 rounded-full px-3.5 text-xs font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-[cubic-bezier(0,0,0.2,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/70 active:scale-[0.97] ${active ? "bg-[var(--brand)]/15 font-semibold text-[var(--brand)] ring-1 ring-inset ring-[var(--brand)]/35" : "border border-line-soft bg-surface-panel/70 text-ink-muted hover:border-line hover:bg-surface-hover hover:text-ink"}`}
    >
      {label}
    </button>
  );
}

// 按 id 记忆化：追加/刷新时旧卡不重渲染（onProcess / onRemix 由 PortalPage useCallback 稳定）。
const WorkCard = memo(function WorkCard({
  work,
  onProcess,
  onRemix,
}: {
  work: ShowcaseWorkCard;
  onProcess: (work: ShowcaseWorkCard) => void;
  onRemix?: (work: ShowcaseWorkCard) => void;
}) {
  const canInspectCanvas = Boolean(work.processAvailable && work.projectId);
  const authorInitial = (work.authorDisplayName || "创").slice(0, 1).toUpperCase();
  const metrics = [
    work.metrics.views != null ? (
      <span key="views" className="inline-flex items-center gap-1 tabular-nums">
        <Eye className="size-3" aria-hidden="true" />
        {formatCount(work.metrics.views)}
      </span>
    ) : null,
    work.metrics.likes != null ? (
      <span key="likes" className="inline-flex items-center gap-1 tabular-nums">
        <Heart className="size-3" aria-hidden="true" />
        {formatCount(work.metrics.likes)}
      </span>
    ) : null,
  ].filter(Boolean);

  return (
    <article
      role="listitem"
      className="group flex flex-col overflow-hidden rounded-2xl border border-line-soft bg-surface-card transition-[background-color,border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-card"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-surface-deep">
        <MediaPlaceholder
          assetId={work.coverAssetId}
          deliveryUrl={work.deliveryUrl}
          label={work.title}
          className="transition-transform duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] group-hover:scale-[1.04]"
        />
        <span className="absolute right-2.5 top-2.5 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-md ring-1 ring-white/15">
          {workTypeLabel(work.workType)}
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/80 via-black/35 to-transparent opacity-90 transition-opacity duration-200 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100"
        />
        {onRemix || canInspectCanvas ? (
          <div className="absolute inset-x-2.5 bottom-2.5 flex flex-wrap items-center gap-1.5 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] lg:translate-y-1.5 lg:opacity-0 lg:group-hover:translate-y-0 lg:group-hover:opacity-100 lg:group-focus-within:translate-y-0 lg:group-focus-within:opacity-100">
            {onRemix ? (
              <button
                type="button"
                onClick={() => onRemix(work)}
                aria-label={`做同款：${work.title}`}
                className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--brand)] px-2.5 text-[11px] font-semibold text-[var(--brand-foreground)] shadow-sm transition-[filter,transform] duration-150 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] active:scale-[0.96]"
              >
                <Sparkles className="size-3" aria-hidden="true" />
                做同款
              </button>
            ) : null}
            {canInspectCanvas ? (
              <button
                type="button"
                onClick={() => onProcess(work)}
                aria-label={`查看画布：${work.title}`}
                className="inline-flex h-7 items-center gap-1 rounded-lg bg-black/60 px-2.5 text-[11px] font-medium text-white/95 backdrop-blur-md ring-1 ring-white/20 transition-[background-color,transform] duration-150 hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96]"
              >
                <Workflow className="size-3" aria-hidden="true" />
                查看画布
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-3">
        <h3 className="truncate text-sm font-semibold tracking-[-0.01em] text-ink" title={work.title}>
          {work.title}
        </h3>
        <div className="mt-auto flex items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <span className="grid size-4 shrink-0 place-items-center rounded-full bg-surface-hover text-[10px] font-semibold text-ink-soft" aria-hidden="true">
              {authorInitial}
            </span>
            <span className="truncate">{work.authorDisplayName}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-2 text-ink-floor">
            {metrics.length ? metrics : <span>精选</span>}
          </span>
        </div>
      </div>
    </article>
  );
}, (prev, next) => prev.work.id === next.work.id && prev.onProcess === next.onProcess && prev.onRemix === next.onRemix);

function workTypeLabel(type: ShowcaseWorkCard["workType"]) {
  return ({ canvas: "画布", "short-film": "短片", animation: "漫剧", advertising: "广告", other: "其他" })[type];
}

function formatCount(value: number) {
  return new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

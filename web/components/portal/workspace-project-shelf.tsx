"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Clock3, FolderOpen, Plus, Search, X } from "lucide-react";
import { toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";
import { fetchRecentProjects, RECENT_PROJECT_MAX_LIMIT, RECENT_PROJECT_PAGE_SIZE, type RecentProject } from "./portal-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { AsyncStateCard, ShelfCardSkeleton } from "./async-state";

type ProjectSortMode = "updated" | "name";

export function WorkspaceProjectShelf({
  authenticated,
  state,
  projects,
  onOpenProject,
  onCreateCanvas,
}: {
  authenticated: boolean;
  state: "loading" | "ready" | "empty" | "error";
  projects: RecentProject[];
  onOpenProject: (project: RecentProject) => void;
  onCreateCanvas: () => void;
}) {
  // 匿名访客不渲染：这是登录用户视角的区块，公开首页不该展示"还没有最近项目"的空态文案。
  const [expanded, setExpanded] = useState<RecentProject[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<ProjectSortMode>("updated");
  useEffect(() => { setExpanded(null); setError(false); }, [projects]);

  const source = useMemo(() => expanded ?? projects, [expanded, projects]);
  const showControls = state === "ready" && source.length >= 2;
  const trimmedQuery = query.trim().toLowerCase();

  const visible = useMemo(() => {
    const matched = trimmedQuery
      ? source.filter((item) => item.name.toLowerCase().includes(trimmedQuery) || (item.modelLabel?.toLowerCase().includes(trimmedQuery) ?? false))
      : source;
    if (sortBy === "name") {
      return [...matched].sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    }
    return [...matched].sort((a, b) => parseTimestamp(b.updatedAt) - parseTimestamp(a.updatedAt));
  }, [source, sortBy, trimmedQuery]);

  const showMore = expanded === null && projects.length >= RECENT_PROJECT_PAGE_SIZE;
  const loadMore = async () => {
    if (loading) return;
    setLoading(true);
    setError(false);
    try {
      setExpanded(await fetchRecentProjects(RECENT_PROJECT_MAX_LIMIT));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  if (!authenticated) return null;
  return (
    <section id="projects" className="cv-auto scroll-mt-24">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-floor">工作区</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-ink sm:text-xl">最近项目</h2>
            {state === "ready" && source.length > 0 ? (
              <Badge variant="secondary" className="h-5 rounded-full px-2 text-[11px] font-medium tabular-nums text-ink-muted">
                {trimmedQuery ? `${visible.length} / ${source.length}` : source.length}
              </Badge>
            ) : null}
          </div>
        </div>
        {state === "ready" && source.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {showControls ? (
              <>
                <div className="w-full sm:w-52">
                  <InputGroup className="h-8 rounded-lg border-line-soft bg-surface-input px-1.5 focus-within:border-[var(--brand)]/50">
                    <InputGroupAddon align="inline-start" className="pointer-events-none">
                      <Search className="size-3.5 text-ink-muted" aria-hidden="true" />
                    </InputGroupAddon>
                    <InputGroupInput
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      aria-label="搜索最近项目"
                      placeholder="搜索画布名称…"
                      className="bg-transparent px-1.5 text-xs"
                    />
                    {query ? (
                      <InputGroupButton
                        type="button"
                        size="icon-xs"
                        aria-label="清空项目搜索"
                        onClick={() => setQuery("")}
                        className="text-ink-muted hover:text-ink"
                      >
                        <X className="size-3" aria-hidden="true" />
                      </InputGroupButton>
                    ) : null}
                  </InputGroup>
                </div>
                <div
                  role="group"
                  aria-label="项目排序"
                  className="inline-flex h-8 items-center rounded-lg border border-line-soft bg-surface-panel p-0.5 text-xs"
                >
                  <SortButton active={sortBy === "updated"} label="最近更新" onClick={() => setSortBy("updated")} />
                  <SortButton active={sortBy === "name"} label="名称" onClick={() => setSortBy("name")} />
                </div>
              </>
            ) : null}
            <Button type="button" variant="outline" size="sm" onClick={onCreateCanvas} className="h-8 border-line-soft bg-surface-card text-xs text-ink-soft hover:border-line-strong hover:bg-surface-hover hover:text-ink">
              <Plus data-icon="inline-start" />
              新建画布
            </Button>
          </div>
        ) : null}
      </div>

      {state === "loading" ? (
        <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 4 }, (_, index) => (
            <ShelfCardSkeleton key={index} />
          ))}
        </div>
      ) : state === "error" ? (
        <div className="mt-4">
          <AsyncStateCard kind="error" title="最近项目暂不可用" body="登录态或项目接口没有返回数据。" />
        </div>
      ) : state === "empty" || source.length === 0 ? (
        <div className="mt-4">
          <EmptyProject onCreateCanvas={onCreateCanvas} />
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-4 flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-surface-panel/60 px-5 py-8 text-center">
          <p className="text-sm font-medium text-ink-soft">没有匹配「{query.trim()}」的画布项目</p>
          <Button type="button" variant="ghost" size="sm" onClick={() => setQuery("")} className="text-xs text-ink-muted hover:text-ink">
            清空搜索条件
          </Button>
        </div>
      ) : (
        <>
          <ul role="list" className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((project) => (
              <li key={project.id}>
                <ProjectCard project={project} onOpen={onOpenProject} />
              </li>
            ))}
          </ul>
          {error ? <p className="mt-3 text-xs text-accent-danger" role="alert">加载更多项目失败</p> : null}
          {showMore ? (
            <div className="mt-5 flex justify-center">
              <Button type="button" variant="outline" disabled={loading} onClick={() => void loadMore()}>
                {loading ? "加载中…" : "查看更多"}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function SortButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`h-7 rounded-md px-2.5 text-xs font-medium transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong ${active ? "bg-surface-hover text-ink shadow-xs" : "text-ink-muted hover:text-ink"}`}
    >
      {label}
    </button>
  );
}

function EmptyProject({ onCreateCanvas }: { onCreateCanvas: () => void }) {
  return (
    <Empty className="min-h-40 rounded-2xl border border-line-soft bg-gradient-to-br from-[var(--brand)]/10 via-surface-panel to-surface-card px-6 py-8 shadow-card">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="size-11 rounded-2xl border border-line-soft bg-surface-card text-[var(--brand)] shadow-xs">
          <FolderOpen className="size-5" />
        </EmptyMedia>
        <EmptyTitle className="text-ink">还没有最近项目</EmptyTitle>
        <EmptyDescription className="max-w-sm text-ink-muted">
          创建你的第一个节点画布，保存后会自动沉淀在这里，下次打开即可无缝续接。
        </EmptyDescription>
      </EmptyHeader>
      <Button type="button" onClick={onCreateCanvas} className="mt-3 h-10 rounded-xl px-4 text-xs font-semibold">
        <Plus data-icon="inline-start" />
        新建画布
      </Button>
    </Empty>
  );
}

// 画布项目可能没有封面资产：无封面或图片加载失败时保持干净的「名称 + 状态 + 相对时间」无图样式。
function ProjectCard({ project, onOpen }: { project: RecentProject; onOpen: (project: RecentProject) => void }) {
  const [coverFailed, setCoverFailed] = useState(false);
  const coverSrc = project.coverUrl ? toBrowserAssetUrl(project.coverUrl) : "";
  const showCover = Boolean(coverSrc) && !coverFailed;
  return (
    <button
      type="button"
      onClick={() => onOpen(project)}
      className="group flex size-full min-h-[128px] flex-col gap-3 rounded-2xl border border-line-soft bg-surface-card p-3.5 text-left transition-[background-color,border-color,box-shadow,transform] duration-200 ease-[cubic-bezier(0,0,0.2,1)] hover:-translate-y-0.5 hover:border-line-strong hover:bg-surface-hover/50 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/70"
    >
      {showCover ? (
        <span className="relative block h-28 w-full shrink-0 overflow-hidden rounded-xl border border-line-soft bg-surface-deep">
          <img
            src={coverSrc}
            alt={project.name}
            loading="lazy"
            decoding="async"
            className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            onError={() => setCoverFailed(true)}
          />
        </span>
      ) : null}
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="truncate text-sm font-semibold tracking-[-0.01em] text-ink" title={project.name}>{project.name}</span>
        <Badge variant="secondary" className="shrink-0 gap-1.5 border border-line-soft bg-surface-panel/90 text-[11px] font-medium text-ink-soft">
          <span className={`size-1.5 rounded-full ${statusDotClass(project.status)}`} aria-hidden="true" />
          {statusLabel(project.status)}
        </Badge>
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        <time
          dateTime={project.updatedAt}
          title={formatDateTime(project.updatedAt)}
          className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs tabular-nums text-ink-floor"
        >
          <Clock3 className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{formatRelativeTime(project.updatedAt)}</span>
        </time>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-hover/80 px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted transition-[background-color,color] duration-150 group-hover:bg-[var(--brand)] group-hover:text-[var(--brand-foreground)] group-focus-visible:bg-[var(--brand)] group-focus-visible:text-[var(--brand-foreground)]">
          继续创作
          <ArrowUpRight className="size-3" aria-hidden="true" />
        </span>
      </div>
    </button>
  );
}

function statusLabel(status: RecentProject["status"]) {
  return ({ draft: "草稿", active: "进行中", archived: "已归档" })[status];
}

function statusDotClass(status: RecentProject["status"]) {
  return ({ draft: "bg-ink-floor", active: "bg-accent-success", archived: "bg-line-strong" })[status];
}

function parseTimestamp(value: string) {
  const ts = Date.parse(value);
  return Number.isNaN(ts) ? 0 : ts;
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "更新时间未知"
    : new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}

function formatRelativeTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "更新时间未知";
  const diffMs = Date.now() - date.getTime();
  if (diffMs < -60_000) return formatShortDate(date);
  if (diffMs < 60_000) return "刚刚";
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)} 分钟前`;
  if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)} 小时前`;
  if (diffMs < 30 * 86_400_000) return `${Math.floor(diffMs / 86_400_000)} 天前`;
  return formatShortDate(date);
}

function formatShortDate(date: Date) {
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

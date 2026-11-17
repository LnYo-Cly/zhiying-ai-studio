"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Clock3, FolderOpen, Plus } from "lucide-react";
import { toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";
import { fetchRecentProjects, RECENT_PROJECT_MAX_LIMIT, RECENT_PROJECT_PAGE_SIZE, type RecentProject } from "./portal-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { AsyncStateCard, ShelfCardSkeleton } from "./async-state";

export function WorkspaceProjectShelf({ authenticated, state, projects, onOpenProject, onCreateCanvas }: { authenticated: boolean; state: "loading" | "ready" | "empty" | "error"; projects: RecentProject[]; onOpenProject: (project: RecentProject) => void; onCreateCanvas: () => void }) {
  // 匿名访客不渲染：这是登录用户视角的区块，公开首页不该展示"还没有最近项目"的空态文案。
  const [expanded, setExpanded] = useState<RecentProject[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => { setExpanded(null); setError(false); }, [projects]);

  const visible = expanded ?? projects;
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
    <section id="projects" className="cv-auto mt-16 scroll-mt-28">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-bold text-ink">最近项目</h2>
        <span className="text-xs text-ink-floor">仅展示当前账号可见项目</span>
      </div>

      {state === "loading" ? (
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 4 }, (_, index) => (
            <ShelfCardSkeleton key={index} />
          ))}
        </div>
      ) : state === "error" ? (
        <div className="mt-5">
          <AsyncStateCard kind="error" title="最近项目暂不可用" body="登录态或项目接口没有返回数据。" />
        </div>
      ) : state === "empty" || visible.length === 0 ? (
        <div className="mt-5">
          <EmptyProject onCreateCanvas={onCreateCanvas} />
        </div>
      ) : (
        <>
          <ul role="list" className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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

function EmptyProject({ onCreateCanvas }: { onCreateCanvas: () => void }) {
  return (
    <Empty className="min-h-36 rounded-[16px] border border-line bg-gradient-to-br from-[var(--brand)]/10 via-white/[0.03] to-transparent px-5 py-8">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="bg-transparent text-ink-floor"><FolderOpen /></EmptyMedia>
        <EmptyTitle className="text-ink-soft">还没有最近项目</EmptyTitle>
        <EmptyDescription className="text-ink-floor">从空白画布开始，项目会在后端保存后出现在这里。</EmptyDescription>
      </EmptyHeader>
      <Button type="button" onClick={onCreateCanvas} className="mt-2 min-h-10 px-3">
        <Plus data-icon="inline-start" />
        打开画布
      </Button>
    </Empty>
  );
}

// 画布项目可能没有封面资产：无封面或图片加载失败时保持原有的「名称 + 状态 + 时间」无图样式。
function ProjectCard({ project, onOpen }: { project: RecentProject; onOpen: (project: RecentProject) => void }) {
  const [coverFailed, setCoverFailed] = useState(false);
  const coverSrc = project.coverUrl ? toBrowserAssetUrl(project.coverUrl) : "";
  const showCover = Boolean(coverSrc) && !coverFailed;
  return (
    <button type="button" onClick={() => onOpen(project)} className="group flex size-full min-h-[124px] flex-col gap-3 rounded-2xl border border-line-soft bg-surface-card p-4 text-left transition-[background-color,border-color,transform] duration-200 ease-[cubic-bezier(0,0,0.2,1)] hover:-translate-y-0.5 hover:border-line hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/70">
      {showCover ? (
        <img
          src={coverSrc}
          alt={project.name}
          loading="lazy"
          decoding="async"
          className="h-24 w-full shrink-0 rounded-xl border border-line-soft object-cover"
          onError={() => setCoverFailed(true)}
        />
      ) : null}
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="truncate text-sm font-semibold text-ink/90" title={project.name}>{project.name}</span>
        <Badge variant="secondary" className="shrink-0">{statusLabel(project.status)}</Badge>
      </div>
      <span className="flex items-center gap-1.5 text-xs tabular-nums text-ink-floor">
        <Clock3 className="size-3 shrink-0" aria-hidden="true" />
        {formatDateTime(project.updatedAt)}
      </span>
      <span className="mt-auto inline-flex items-center gap-1 text-xs font-semibold text-ink-floor transition-[color] duration-150 group-hover:text-[var(--brand)]">
        打开项目
        <ArrowUpRight className="size-3" aria-hidden="true" />
      </span>
    </button>
  );
}

function statusLabel(status: RecentProject["status"]) {
  return ({ draft: "草稿", active: "进行中", archived: "已归档" })[status];
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "更新时间未知"
    : new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(date);
}

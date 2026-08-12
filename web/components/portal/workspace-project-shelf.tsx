"use client";

import { ArrowUpRight, Clock3, FolderOpen, Plus } from "lucide-react";
import type { RecentProject } from "./portal-api";
import { MediaPlaceholder } from "./media-placeholder";
import { AsyncStateCard } from "./async-state";

export function WorkspaceProjectShelf({ state, projects, onOpenProject, onCreateCanvas }: { state: "loading" | "ready" | "empty" | "error"; projects: RecentProject[]; onOpenProject: (project: RecentProject) => void; onCreateCanvas: () => void }) {
  return (
    <section id="projects" className="mt-16 scroll-mt-28">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-bold text-white">最近项目</h2>
        <span className="text-xs text-white/35">仅展示当前账号可见项目</span>
      </div>

      {state === "loading" ? (
        <div className="mt-5 grid grid-cols-1 gap-3 md:flex md:gap-4 md:overflow-x-auto md:pb-3 md:[scrollbar-width:none] md:[&::-webkit-scrollbar]:hidden" aria-hidden="true">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="md:w-[260px] md:shrink-0">
              <div className="aspect-video animate-pulse rounded-[18px] bg-gradient-to-br from-[var(--brand)]/15 via-white/[0.05] to-transparent" />
            </div>
          ))}
        </div>
      ) : state === "error" ? (
        <div className="mt-5">
          <AsyncStateCard kind="error" title="最近项目暂不可用" body="登录态或项目接口没有返回数据。" />
        </div>
      ) : state === "empty" || projects.length === 0 ? (
        <div className="mt-5">
          <EmptyProject onCreateCanvas={onCreateCanvas} />
        </div>
      ) : (
        <ul role="list" className="mt-5 grid grid-cols-1 gap-3 md:flex md:snap-x md:gap-4 md:overflow-x-auto md:pb-3 md:[scrollbar-width:none] md:[&::-webkit-scrollbar]:hidden">
          {projects.map((project) => (
            <li key={project.id} className="md:w-[260px] md:shrink-0 md:snap-start">
              <ProjectCard project={project} onOpen={onOpenProject} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EmptyProject({ onCreateCanvas }: { onCreateCanvas: () => void }) {
  return (
    <div className="flex min-h-36 flex-col items-center justify-center rounded-[18px] border border-white/10 bg-gradient-to-br from-[var(--brand)]/10 via-white/[0.03] to-transparent px-5 py-8 text-center">
      <FolderOpen className="size-5 text-white/40" aria-hidden="true" />
      <p className="mt-2 text-sm font-semibold text-white/75">还没有最近项目</p>
      <p className="mt-1 text-xs text-white/45">从空白画布开始，项目会在后端保存后出现在这里。</p>
      <button type="button" onClick={onCreateCanvas} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--brand)] px-3 text-sm font-semibold text-[var(--brand-foreground)] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0,0,0.2,1)] hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] active:scale-[0.96]">
        <Plus className="size-4" aria-hidden="true" />
        打开画布
      </button>
    </div>
  );
}

function ProjectCard({ project, onOpen }: { project: RecentProject; onOpen: (project: RecentProject) => void }) {
  return (
    <button type="button" onClick={() => onOpen(project)} className="group block w-full overflow-hidden rounded-[18px] border border-white/[0.08] bg-[#171b17] text-left transition-[background-color,border-color,transform] duration-200 ease-[cubic-bezier(0,0,0.2,1)] hover:-translate-y-0.5 hover:border-white/15 hover:bg-[#1c201c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/70">
      <div className="relative aspect-video overflow-hidden">
        <MediaPlaceholder assetId={project.coverAssetId} deliveryUrl={project.deliveryUrl} label={project.name} className="transition-transform duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] group-hover:scale-[1.03]" />
        <span className="absolute right-2 top-2 rounded-md bg-black/55 px-2 py-1 text-[10px] font-semibold text-white/70">{statusLabel(project.status)}</span>
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100" />
      </div>
      <div className="p-3">
        <p className="truncate text-sm font-semibold text-white/90">{project.name}</p>
        <p className="mt-1 flex items-center gap-1 truncate text-xs text-white/45">
          <Clock3 className="size-3" aria-hidden="true" />
          {formatDate(project.updatedAt)}
        </p>
        <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-white/55 transition-[color] duration-150 group-hover:text-[var(--brand)]">
          打开项目
          <ArrowUpRight className="size-3" aria-hidden="true" />
        </span>
      </div>
    </button>
  );
}

function statusLabel(status: RecentProject["status"]) {
  return ({ draft: "草稿", active: "进行中", archived: "已归档" })[status];
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "更新时间未知" : new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(date);
}

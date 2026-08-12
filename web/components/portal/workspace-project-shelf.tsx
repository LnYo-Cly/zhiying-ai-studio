"use client";

import { ArrowUpRight, Clock3, FolderOpen, Plus } from "lucide-react";
import type { RecentProject } from "./portal-api";
import { MediaPlaceholder } from "./media-placeholder";
import { LoadingSkeleton, AsyncStateCard } from "./async-state";
import { SectionHeading } from "./showcase-carousel";

export function WorkspaceProjectShelf({ state, projects, onOpenProject, onCreateCanvas }: { state: "loading" | "ready" | "empty" | "error"; projects: RecentProject[]; onOpenProject: (project: RecentProject) => void; onCreateCanvas: () => void }) {
  return <section id="projects" className="mt-16 scroll-mt-28"><SectionHeading eyebrow="工作台" title="最近项目" actionLabel="仅展示当前账号可见项目" />{state === "loading" ? <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <LoadingSkeleton key={index} className="aspect-[1.3]" />)}</div> : state === "error" ? <div className="mt-5"><AsyncStateCard kind="error" title="最近项目暂不可用" body="登录态或项目接口没有返回数据。" /></div> : state === "empty" || projects.length === 0 ? <div className="mt-5"><EmptyProject onCreateCanvas={onCreateCanvas} /></div> : <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">{projects.map((project) => <ProjectCard key={project.id} project={project} onOpen={onOpenProject} />)}</div>}</section>;
}

function EmptyProject({ onCreateCanvas }: { onCreateCanvas: () => void }) {
  return <div className="flex min-h-36 flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-5 py-8 text-center"><FolderOpen className="size-5 text-white/35" aria-hidden="true" /><p className="mt-2 text-sm font-semibold text-white/75">还没有最近项目</p><p className="mt-1 text-xs text-white/40">从空白画布开始，项目会在后端保存后出现在这里。</p><button type="button" onClick={onCreateCanvas} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-white px-3 text-sm font-semibold text-[#141414] transition-[background-color,transform] duration-150 hover:bg-[#d1fae5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.96]"><Plus className="size-4" aria-hidden="true" />打开画布</button></div>;
}

function ProjectCard({ project, onOpen }: { project: RecentProject; onOpen: (project: RecentProject) => void }) {
  return <button type="button" onClick={() => onOpen(project)} className="group overflow-hidden rounded-xl border border-white/[0.08] bg-[#1b1b1b] text-left transition-[background-color,border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-white/15 hover:bg-[#222] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"><div className="relative aspect-[1.3] overflow-hidden"><MediaPlaceholder assetId={project.coverAssetId} deliveryUrl={project.deliveryUrl} label={project.name} /><span className="absolute right-2 top-2 rounded-md bg-black/50 px-2 py-1 text-[10px] font-semibold text-white/60">{statusLabel(project.status)}</span></div><div className="p-3"><p className="truncate text-sm font-semibold text-white/85">{project.name}</p><p className="mt-1 flex items-center gap-1 truncate text-xs text-white/40"><Clock3 className="size-3" aria-hidden="true" />{formatDate(project.updatedAt)}</p><span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-white/55 transition-[color] duration-150 group-hover:text-white">打开项目<ArrowUpRight className="size-3" aria-hidden="true" /></span></div></button>;
}

function statusLabel(status: RecentProject["status"]) {
  return ({ draft: "草稿", active: "进行中", archived: "已归档" })[status];
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "更新时间未知" : new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(date);
}

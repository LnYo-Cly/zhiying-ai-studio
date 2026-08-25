"use client";

import { useEffect, useRef } from "react";
import { BookOpen, Plus, Search, Trash2 } from "lucide-react";
import type { WorldbookDocument, WorldbookEntry, WorldbookEntryKind } from "@/lib/zhiying/worldbook-model";
import { createWorldbookEntry, filterWorldbookEntries, worldbookEntryKinds, worldbookReferenceToken } from "@/lib/zhiying/worldbook-model";

export function WorldbookSidebar({ document, selectedId, query, kind, onSelect, onQueryChange, onKindChange, onCreate }: {
  document: WorldbookDocument;
  selectedId: string | null;
  query: string;
  kind: WorldbookEntryKind | "all";
  onSelect: (id: string) => void;
  onQueryChange: (value: string) => void;
  onKindChange: (kind: WorldbookEntryKind | "all") => void;
  onCreate: (entry: WorldbookEntry) => void;
}) {
  const entries = filterWorldbookEntries(document, kind, query);
  return (
    <div className="flex size-full min-h-0 flex-col bg-surface-panel text-ink">
      <div className="border-b border-line-soft p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-black uppercase tracking-[0.12em] text-ink-soft">世界书</span>
          <button type="button" className="grid size-7 place-items-center rounded-md text-ink-floor hover:bg-surface-hover hover:text-ink" onClick={() => onCreate(createWorldbookEntry("character"))} aria-label="新增世界书条目" title="新增条目"><Plus className="size-3.5" /></button>
        </div>
        <label className="mt-2 flex h-8 items-center gap-2 rounded-md border border-line bg-surface-node px-2 text-ink-muted">
          <Search className="size-3.5" />
          <input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="搜索条目" className="min-w-0 flex-1 bg-transparent text-xs text-ink-soft outline-none placeholder:text-ink-muted" />
        </label>
        <div className="mt-2 flex gap-1 overflow-x-auto pb-0.5">
          <button type="button" className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-bold ${kind === "all" ? "bg-surface-hover text-ink" : "text-ink-floor hover:bg-surface-hover hover:text-ink"}`} onClick={() => onKindChange("all")}>全部</button>
          {worldbookEntryKinds.map((item) => <button key={item.kind} type="button" className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-bold ${kind === item.kind ? "bg-surface-hover text-ink" : "text-ink-floor hover:bg-surface-hover hover:text-ink"}`} onClick={() => onKindChange(item.kind)}>{item.label}</button>)}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-1.5">
        {entries.map((entry) => <button key={entry.id} type="button" className={`mb-0.5 w-full rounded-lg px-2.5 py-2 text-left transition-colors ${selectedId === entry.id ? "bg-surface-hover" : "hover:bg-surface-hover/60"}`} onClick={() => onSelect(entry.id)}><div className="flex items-center gap-2"><span className={`size-1.5 rounded-full ${entry.hard ? "bg-rose-400" : "bg-ink-muted"}`} title={entry.hard ? "硬设定" : undefined} /><span className="min-w-0 flex-1 truncate text-xs font-bold text-ink-soft">{entry.title}</span></div><div className="mt-1 truncate pl-3.5 text-[11px] text-ink-muted">{entry.summary}</div></button>)}
        {entries.length === 0 ? <div className="p-4 text-center text-xs text-ink-muted">暂无匹配条目</div> : null}
      </div>
      <div className="flex items-center gap-1.5 border-t border-line-soft px-3 py-2 text-[10px] text-ink-muted"><span className="size-1.5 rounded-full bg-rose-400" />硬设定（随生成提示词注入）</div>
    </div>
  );
}

export function WorldbookEditor({ document, entry, onDocumentChange, onEntryChange, onDelete, onCreate }: {
  document: WorldbookDocument;
  entry?: WorldbookEntry;
  onDocumentChange: (patch: Partial<WorldbookDocument>) => void;
  onEntryChange: (entry: WorldbookEntry) => void;
  onDelete: (id: string) => void;
  onCreate: (entry: WorldbookEntry) => void;
}) {
  const titleRef = useRef<HTMLInputElement>(null);
  const focusedEntryId = useRef<string | null>(null);
  useEffect(() => {
    if (!entry || focusedEntryId.current === entry.id) return;
    focusedEntryId.current = entry.id;
    if (entry.title === "未命名条目") {
      titleRef.current?.focus();
      titleRef.current?.select();
    }
  }, [entry]);

  return (
    <div className="size-full overflow-auto bg-surface-deep p-4 text-ink sm:p-6">
      <div className="mx-auto max-w-[760px]">
        <div className="flex items-end justify-between gap-4 border-b border-line-soft pb-4"><div><div className="text-xs font-black uppercase tracking-[0.16em] text-ink-muted">叙事上下文</div><h1 className="mt-1 text-xl font-black tracking-[-0.04em] text-ink">世界书</h1></div><button type="button" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-bold text-primary-foreground hover:bg-surface-hover" onClick={() => onCreate(createWorldbookEntry("character"))}><Plus className="size-3.5" /> 新条目</button></div>
        <section className="mt-5 border-b border-line-soft pb-5">
          <div className="text-xs font-black text-ink-soft">项目级规则</div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold text-ink-floor">基调<textarea value={document.tone} onChange={(event) => onDocumentChange({ tone: event.target.value })} className="mt-1.5 min-h-20 w-full resize-y rounded-md border border-line bg-surface-node p-2.5 text-sm font-medium text-ink-soft outline-none focus:border-line-strong focus:ring-1 focus:ring-line-strong/60" /><span className="mt-1 block text-[10px] font-medium text-ink-muted">此句正注入拆镜与每一镜的生成提示词</span></label>
            <label className="text-xs font-bold text-ink-floor">画风<textarea value={document.style} onChange={(event) => onDocumentChange({ style: event.target.value })} className="mt-1.5 min-h-20 w-full resize-y rounded-md border border-line bg-surface-node p-2.5 text-sm font-medium text-ink-soft outline-none focus:border-line-strong focus:ring-1 focus:ring-line-strong/60" /><span className="mt-1 block text-[10px] font-medium text-ink-muted">此句正注入拆镜与每一镜的生成提示词</span></label>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">{document.hardRules.map((rule, index) => <span key={`${rule}-${index}`} title="随拆镜与每一镜的生成提示词注入" className="rounded-md bg-rose-400/15 px-2 py-1 text-[11px] font-bold text-rose-300">硬规则 · {rule}</span>)}</div>
        </section>
        {entry ? (
          <section className="mt-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap gap-1">
                  {worldbookEntryKinds.map((item) => <button key={item.kind} type="button" className={`rounded-md px-2 py-1 text-[11px] font-bold ${entry.kind === item.kind ? "bg-surface-hover text-ink" : "text-ink-floor hover:bg-surface-hover hover:text-ink"}`} onClick={() => onEntryChange({ ...entry, kind: item.kind })}>{item.label}</button>)}
                </div>
                <div className="mt-1.5 text-xs text-ink-muted">显式引用：{worldbookReferenceToken(entry)}</div>
              </div>
              <button type="button" className="grid size-8 shrink-0 place-items-center rounded-md text-ink-floor hover:bg-rose-400/15 hover:text-rose-300" onClick={() => onDelete(entry.id)} aria-label="删除世界书条目" title="删除条目"><Trash2 className="size-3.5" /></button>
            </div>
            <div className="mt-4 grid gap-3">
              <label className="text-xs font-bold text-ink-floor">标题<input ref={titleRef} value={entry.title} onChange={(event) => onEntryChange({ ...entry, title: event.target.value })} className="mt-1.5 h-9 w-full rounded-md border border-line bg-surface-node px-2.5 text-sm font-bold text-ink-soft outline-none focus:border-line-strong focus:ring-1 focus:ring-line-strong/60" /></label>
              <label className="text-xs font-bold text-ink-floor">摘要<input value={entry.summary} onChange={(event) => onEntryChange({ ...entry, summary: event.target.value })} className="mt-1.5 h-9 w-full rounded-md border border-line bg-surface-node px-2.5 text-sm text-ink-soft outline-none focus:border-line-strong focus:ring-1 focus:ring-line-strong/60" /></label>
              <label className="text-xs font-bold text-ink-floor">设定<textarea value={entry.details} onChange={(event) => onEntryChange({ ...entry, details: event.target.value })} className="mt-1.5 min-h-40 w-full resize-y rounded-md border border-line bg-surface-node p-2.5 text-sm leading-6 text-ink-soft outline-none focus:border-line-strong focus:ring-1 focus:ring-line-strong/60" /></label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-ink-floor"><input type="checkbox" checked={entry.hard} onChange={(event) => onEntryChange({ ...entry, hard: event.target.checked })} className="size-3.5 accent-rose-400" />硬设定（随生成提示词注入）</label>
              {entry.tags.map((tag) => <span key={tag} className="rounded-md bg-surface-hover px-1.5 py-0.5 text-[10px] font-bold text-ink-muted">{tag}</span>)}
            </div>
          </section>
        ) : (
          <div className="mt-10 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line-strong px-6 py-14 text-center">
            <span className="grid size-11 place-items-center rounded-xl bg-surface-hover/60 text-ink-floor"><BookOpen className="size-5" /></span>
            <div>
              <p className="text-sm font-bold text-ink">还没有选中的条目</p>
              <p className="mt-1.5 text-xs leading-5 text-ink-muted">世界书集中管理整部短剧的画风与基调。画风与基调会自动注入剧本拆镜和每一镜的生成提示词；条目用于集中记录角色/场景设定。</p>
            </div>
            <button type="button" className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-bold text-primary-foreground transition hover:opacity-90" onClick={() => onCreate(createWorldbookEntry("character"))}><Plus className="size-3.5" /> 新建条目</button>
          </div>
        )}
      </div>
    </div>
  );
}

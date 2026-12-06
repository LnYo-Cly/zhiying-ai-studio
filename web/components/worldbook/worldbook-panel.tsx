"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, Plus, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { WorldbookDocument, WorldbookEntry, WorldbookEntryKind } from "@/lib/zhiying/worldbook-model";
import { createWorldbookEntry, filterWorldbookEntries, worldbookEntryKinds } from "@/lib/zhiying/worldbook-model";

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
          <span className="text-xs font-bold text-ink-soft">世界书</span>
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => onCreate(createWorldbookEntry("character"))} aria-label="新增世界书条目" title="新增条目">
            <Plus className="size-3.5" />
          </Button>
        </div>
        <label className="mt-2 flex h-8 items-center gap-2 rounded-md border border-line bg-surface-node px-2 text-ink-muted">
          <Search className="size-3.5" />
          <input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="搜索条目" className="min-w-0 flex-1 bg-transparent text-xs text-ink-soft outline-none placeholder:text-ink-muted" />
        </label>
        <div className="mt-2 flex flex-wrap gap-1">
          <button type="button" aria-pressed={kind === "all"} className={`rounded-md px-1.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong ${kind === "all" ? "bg-surface-hover text-ink" : "text-ink-floor hover:bg-surface-hover hover:text-ink"}`} onClick={() => onKindChange("all")}>全部</button>
          {worldbookEntryKinds.map((item) => (
            <button key={item.kind} type="button" aria-pressed={kind === item.kind} className={`rounded-md px-1.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong ${kind === item.kind ? "bg-surface-hover text-ink" : "text-ink-floor hover:bg-surface-hover hover:text-ink"}`} onClick={() => onKindChange(item.kind)}>{item.label}</button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 divide-y divide-line-soft/50 overflow-auto px-1.5 py-1">
        {entries.map((entry) => (
          <button key={entry.id} type="button" aria-current={selectedId === entry.id ? "true" : undefined} className={`w-full rounded-md px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong ${selectedId === entry.id ? "bg-surface-hover" : "hover:bg-surface-hover/60"}`} onClick={() => onSelect(entry.id)}>
            <div className="flex items-center gap-2">
              <span className={`size-1.5 shrink-0 rounded-full ${entry.hard ? "bg-accent-danger" : "bg-ink-muted"}`} title={entry.hard ? "硬设定" : undefined} />
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-ink-soft">{entry.title}</span>
            </div>
            <div className="mt-0.5 truncate pl-3.5 text-[11px] text-ink-muted">{entry.summary}</div>
          </button>
        ))}
        {entries.length === 0 ? <div className="p-4 text-center text-xs text-ink-muted">暂无匹配条目</div> : null}
      </div>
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
  const [ruleDraft, setRuleDraft] = useState("");
  const [tagDraft, setTagDraft] = useState("");

  useEffect(() => {
    if (!entry || focusedEntryId.current === entry.id) return;
    focusedEntryId.current = entry.id;
    if (entry.title === "未命名条目") {
      titleRef.current?.focus();
      titleRef.current?.select();
    }
  }, [entry]);

  const addHardRule = () => {
    const cleaned = ruleDraft.trim();
    if (!cleaned) return;
    if (!document.hardRules.includes(cleaned)) {
      onDocumentChange({ hardRules: [...document.hardRules, cleaned] });
    }
    setRuleDraft("");
  };

  const removeHardRule = (index: number) => {
    onDocumentChange({ hardRules: document.hardRules.filter((_, i) => i !== index) });
  };

  const addEntryTag = () => {
    if (!entry) return;
    const cleaned = tagDraft.trim();
    if (!cleaned) return;
    if (!entry.tags.includes(cleaned)) {
      onEntryChange({ ...entry, tags: [...entry.tags, cleaned] });
    }
    setTagDraft("");
  };

  return (
    <div className="size-full overflow-auto bg-surface-deep px-4 pb-10 pe-[calc(1rem_+_var(--agent-overlay-w,0px))] pt-20 text-ink sm:px-6 sm:pe-[calc(1.5rem_+_var(--agent-overlay-w,0px))] lg:ps-16">
      <div className="mx-auto max-w-[760px]">
        <div className="flex items-center justify-between gap-4 border-b border-line-soft pb-4">
          <div>
            <h2 className="text-xl font-bold tracking-[-0.03em] text-ink">世界书</h2>
            <p className="mt-1 text-xs text-ink-muted">统一维护整部作品的基调、画风与硬规则，自动注入拆镜与分镜生成提示词。</p>
          </div>
          <Button type="button" size="sm" className="gap-1.5" onClick={() => onCreate(createWorldbookEntry("character"))}>
            <Plus className="size-3.5" /> 新条目
          </Button>
        </div>

        <section className="mt-6 border-b border-line-soft pb-6" aria-label="项目级规则">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-bold text-ink-soft">项目级规则</h3>
            <span className="text-[11px] tabular-nums text-ink-muted">{document.hardRules.length} 条硬规则</span>
          </div>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-semibold text-ink-muted">
              基调
              <textarea value={document.tone} onChange={(event) => onDocumentChange({ tone: event.target.value })} placeholder="例如：克制悬疑、雨夜冷峻、慢节奏留白" className="mt-1.5 min-h-20 w-full resize-y rounded-md border border-line bg-surface-node p-2.5 text-sm font-normal text-ink outline-none placeholder:text-ink-floor focus:border-line-strong focus:ring-1 focus:ring-line-strong/60" />
            </label>
            <label className="text-xs font-semibold text-ink-muted">
              画风
              <textarea value={document.style} onChange={(event) => onDocumentChange({ style: event.target.value })} placeholder="例如：国风赛博漫剧、胶片颗粒、冷蓝霓虹背光" className="mt-1.5 min-h-20 w-full resize-y rounded-md border border-line bg-surface-node p-2.5 text-sm font-normal text-ink outline-none placeholder:text-ink-floor focus:border-line-strong focus:ring-1 focus:ring-line-strong/60" />
            </label>
          </div>

          <div className="mt-4 space-y-2">
            {document.hardRules.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {document.hardRules.map((rule, index) => (
                  <span key={`${rule}-${index}`} data-hard-rule-item className="inline-flex items-center gap-1 rounded-md border border-accent-danger/25 bg-accent-danger/10 py-1 pl-2 pr-1 text-[11px] font-medium text-accent-danger">
                    <span>硬规则 · {rule}</span>
                    <button
                      type="button"
                      onClick={() => removeHardRule(index)}
                      aria-label={`移除硬规则：${rule}`}
                      className="grid size-4 place-items-center rounded hover:bg-accent-danger/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              <input
                value={ruleDraft}
                onChange={(event) => setRuleDraft(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addHardRule(); } }}
                placeholder="新增项目硬规则（如：保持主角短发与黑色短夹克一致），按 Enter 添加"
                aria-label="新增项目硬规则"
                className="h-8 min-w-0 flex-1 rounded-md border border-line bg-surface-node px-2.5 text-xs text-ink outline-none placeholder:text-ink-floor focus:border-line-strong focus:ring-1 focus:ring-line-strong/60"
              />
              <Button type="button" size="sm" variant="outline" className="h-8 px-2.5 text-xs" disabled={!ruleDraft.trim()} onClick={addHardRule}>
                <Plus className="size-3" /> 添加规则
              </Button>
            </div>
          </div>
        </section>

        {entry ? (
          <section className="mt-6" aria-label="世界书条目编辑">
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1">
                {worldbookEntryKinds.map((item) => (
                  <button key={item.kind} type="button" aria-pressed={entry.kind === item.kind} className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong ${entry.kind === item.kind ? "bg-surface-hover text-ink" : "text-ink-floor hover:bg-surface-hover hover:text-ink"}`} onClick={() => onEntryChange({ ...entry, kind: item.kind })}>{item.label}</button>
                ))}
              </div>
              <Button type="button" variant="ghost" size="icon-sm" className="text-ink-floor hover:bg-accent-danger/15 hover:text-accent-danger" onClick={() => onDelete(entry.id)} aria-label="删除世界书条目" title="删除条目">
                <Trash2 className="size-3.5" />
              </Button>
            </div>
            <div className="mt-4 grid gap-3.5">
              <label className="text-xs font-semibold text-ink-muted">
                标题
                <input ref={titleRef} value={entry.title} onChange={(event) => onEntryChange({ ...entry, title: event.target.value })} className="mt-1.5 h-9 w-full rounded-md border border-line bg-surface-node px-2.5 text-sm font-semibold text-ink outline-none focus:border-line-strong focus:ring-1 focus:ring-line-strong/60" />
              </label>
              <label className="text-xs font-semibold text-ink-muted">
                摘要
                <input value={entry.summary} onChange={(event) => onEntryChange({ ...entry, summary: event.target.value })} className="mt-1.5 h-9 w-full rounded-md border border-line bg-surface-node px-2.5 text-sm font-normal text-ink outline-none focus:border-line-strong focus:ring-1 focus:ring-line-strong/60" />
              </label>
              <label className="text-xs font-semibold text-ink-muted">
                设定
                <textarea value={entry.details} onChange={(event) => onEntryChange({ ...entry, details: event.target.value })} className="mt-1.5 min-h-40 w-full resize-y rounded-md border border-line bg-surface-node p-2.5 text-sm font-normal leading-6 text-ink outline-none focus:border-line-strong focus:ring-1 focus:ring-line-strong/60" />
              </label>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                <input type="checkbox" checked={entry.hard} onChange={(event) => onEntryChange({ ...entry, hard: event.target.checked })} className="size-3.5 accent-accent-danger" />
                硬设定（始终注入生成提示词）
              </label>
              <span className="h-3.5 w-px bg-line-soft" aria-hidden="true" />
              {entry.tags.map((tag, index) => (
                <span key={`${tag}-${index}`} className="inline-flex items-center gap-1 rounded-md bg-surface-hover py-0.5 pl-2 pr-1 text-[11px] font-medium text-ink-muted">
                  {tag}
                  <button
                    type="button"
                    aria-label={`移除标签：${tag}`}
                    onClick={() => onEntryChange({ ...entry, tags: entry.tags.filter((_, i) => i !== index) })}
                    className="grid size-3.5 place-items-center rounded hover:bg-surface-card hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
                  >
                    <X className="size-2.5" />
                  </button>
                </span>
              ))}
              <input
                value={tagDraft}
                onChange={(event) => setTagDraft(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addEntryTag(); } }}
                placeholder="+ 标签"
                aria-label="新增条目标签"
                className="h-6 w-24 rounded-md border border-line-soft bg-transparent px-2 text-[11px] text-ink outline-none placeholder:text-ink-floor focus:border-line-strong"
              />
            </div>
          </section>
        ) : (
          <div className="mt-12 flex flex-col items-center gap-3 py-10 text-center">
            <BookOpen className="size-6 text-ink-floor" aria-hidden="true" />
            <div className="max-w-md">
              <p className="text-sm font-semibold text-ink">还没有选中的条目</p>
              <p className="mt-1 text-xs leading-5 text-ink-muted">在左侧选择已有条目，或新建角色、场景与设定规则。</p>
            </div>
            <Button type="button" size="sm" variant="outline" className="mt-1 gap-1.5" onClick={() => onCreate(createWorldbookEntry("character"))}>
              <Plus className="size-3.5" /> 新建条目
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

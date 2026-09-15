"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  CHARACTER_LIBRARY_FILTER_TAGS,
  CHARACTER_LIBRARY_RECENT_IDS,
  CHARACTER_LIBRARY_STATIC,
  filterCharacterLibrary,
  type CharacterLibraryEntry,
} from "@/lib/zhiying/character-library-static";
import { CharacterLibraryCard } from "./character-library-card";
import { CharacterLibraryQuadPreview } from "./character-library-quad-preview";

export interface CharacterLibraryModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: (entry: CharacterLibraryEntry) => void;
}

export function CharacterLibraryModal({ open, onOpenChange, onApply }: CharacterLibraryModalProps) {
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const cardStripRef = useRef<HTMLDivElement | null>(null);
  const [tag, setTag] = useState("全部");
  const [recentOnly, setRecentOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(CHARACTER_LIBRARY_STATIC[0]?.id ?? null);
  const entries = useMemo(() => filterCharacterLibrary(CHARACTER_LIBRARY_STATIC, { tag, recentOnly, recentIds: CHARACTER_LIBRARY_RECENT_IDS }), [recentOnly, tag]);
  const selectedEntry = entries.find((entry) => entry.id === selectedId) ?? entries[0] ?? null;
  const selectedIndex = selectedEntry ? entries.findIndex((entry) => entry.id === selectedEntry.id) : -1;

  useEffect(() => {
    if (!open) return;
    setTag("全部");
    setRecentOnly(false);
    setSelectedId(CHARACTER_LIBRARY_STATIC[0]?.id ?? null);
  }, [open]);

  useEffect(() => {
    if (selectedEntry && selectedEntry.id !== selectedId) setSelectedId(selectedEntry.id);
    if (!selectedEntry && selectedId !== null) setSelectedId(null);
  }, [selectedEntry, selectedId]);

  useEffect(() => {
    const selectedCard = cardStripRef.current?.querySelector<HTMLElement>(
      '[data-character-card][aria-pressed="true"]',
    );
    selectedCard?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedEntry?.id]);

  function shiftSelection(direction: -1 | 1) {
    const next = entries[selectedIndex + direction];
    if (next) setSelectedId(next.id);
  }

  function applySelected() {
    if (!selectedEntry) return;
    onApply(selectedEntry);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent initialFocus={titleRef} data-character-library-modal className="flex h-[min(700px,calc(100dvh-1rem))] w-[min(900px,calc(100vw-1rem))] max-w-[900px] flex-col gap-0 overflow-hidden rounded-[16px] border border-line-strong bg-surface-toolbar p-0 text-ink shadow-pop sm:max-w-[900px]">
        <DialogHeader className="shrink-0 border-b border-line-soft px-5 py-4 pr-14">
          <DialogTitle ref={titleRef} tabIndex={-1} className="text-base font-bold text-ink outline-none">角色库</DialogTitle>
          <DialogDescription className="sr-only">选择一套角色视觉资产并应用到当前画布。</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {selectedEntry ? (
            <section className="grid gap-5 lg:grid-cols-[minmax(230px,0.78fr)_minmax(0,1.22fr)]" data-character-feature>
              <div className="flex min-w-0 flex-col">
                <div className="mb-3">
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-accent-info">精选角色</p>
                   <h2 className="mt-1 text-xl font-bold leading-tight text-ink">{selectedEntry.name}</h2>
                  <div className="mt-3 flex flex-wrap gap-1.5" data-character-tags>
                    {selectedEntry.tags.map((value) => <span key={value} className="rounded-full border border-line-soft bg-surface-hover px-2 py-1 text-[10px] font-semibold text-ink-muted">{value}</span>)}
                  </div>
                </div>
                <p className="mt-auto max-w-md border-l-2 border-accent-info/50 pl-3 text-[12px] leading-5 text-ink-muted">{selectedEntry.description}</p>
                <Button type="button" className="mt-5 h-10 w-full gap-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/80" onClick={applySelected} aria-label="应用至画布">
                  <Plus className="size-4" aria-hidden="true" />
                  应用至画布
                </Button>
              </div>
              <CharacterLibraryQuadPreview entry={selectedEntry} />
            </section>
          ) : (
            <div className="grid min-h-48 place-items-center text-sm text-ink-floor" data-character-empty>没有符合当前筛选的角色</div>
          )}
        </div>

        <section className="shrink-0 border-t border-line-soft px-5 py-3" data-character-library-browser>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Popover>
              <PopoverTrigger render={<button type="button" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-soft bg-surface-hover px-3 text-[11px] font-semibold text-ink-soft transition hover:border-line-strong" aria-label="角色筛选" />}>
                角色筛选{tag !== "全部" ? ` · ${tag}` : ""}<ChevronDown className="size-3.5 text-ink-floor" aria-hidden="true" />
              </PopoverTrigger>
              <PopoverContent side="top" align="start" className="w-44 rounded-xl border border-line-strong bg-surface-popover p-1.5 text-ink-soft" data-character-filter-menu>
                {CHARACTER_LIBRARY_FILTER_TAGS.map((value) => <button key={value} type="button" className={`flex h-8 w-full items-center rounded-lg px-2.5 text-left text-[11px] transition hover:bg-surface-hover ${tag === value ? "bg-surface-hover font-bold text-ink" : ""}`} onClick={() => setTag(value)}>{value}</button>)}
              </PopoverContent>
            </Popover>
            <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 text-[11px] font-semibold text-ink-muted hover:bg-surface-hover">
              <input type="checkbox" checked={recentOnly} onChange={(event) => setRecentOnly(event.target.checked)} className="size-3.5 accent-white" />
              最近使用
            </label>
            <span className="ml-auto text-[10px] tabular-nums text-ink-floor">{entries.length} 个角色</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="grid size-8 shrink-0 place-items-center rounded-full border border-line-soft bg-surface-hover text-ink-muted transition hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-35" onClick={() => shiftSelection(-1)} disabled={selectedIndex <= 0} aria-label="上一个角色" title="上一个角色"><ChevronLeft className="size-4" /></button>
            <div ref={cardStripRef} className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" data-character-card-strip>
              {entries.map((entry) => <CharacterLibraryCard key={entry.id} entry={entry} selected={entry.id === selectedEntry?.id} onSelect={() => setSelectedId(entry.id)} />)}
            </div>
            <button type="button" className="grid size-8 shrink-0 place-items-center rounded-full border border-line-soft bg-surface-hover text-ink-muted transition hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-35" onClick={() => shiftSelection(1)} disabled={selectedIndex < 0 || selectedIndex >= entries.length - 1} aria-label="下一个角色" title="下一个角色"><ChevronRight className="size-4" /></button>
          </div>
        </section>
      </DialogContent>
    </Dialog>
  );
}

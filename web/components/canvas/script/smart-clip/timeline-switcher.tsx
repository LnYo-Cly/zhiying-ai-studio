"use client";

import { useState } from "react";
import { Check, ChevronDown, Clapperboard, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type TimelineListItem = { id: string; title: string };

/**
 * 时间线切换器（工具条）：成片节点即时间线 —— 列表切换 + 新建 + 重命名 + 删除。
 * 一个 smart-clip 节点 = 一条成片时间线，多节点即多时间线。
 */
export function TimelineSwitcher({ timelines, activeId, readOnly, onSelect, onCreate, onRename, onDelete }: {
  timelines: TimelineListItem[];
  activeId?: string;
  readOnly?: boolean;
  onSelect: (id: string) => void;
  onCreate?: () => void;
  onRename?: (id: string, title: string) => void;
  onDelete?: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null);
  const active = timelines.find((item) => item.id === activeId);

  const commitRename = () => {
    if (renaming && renaming.draft.trim()) onRename?.(renaming.id, renaming.draft.trim());
    setRenaming(null);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button type="button" size="sm" variant="ghost" className="max-w-[160px] gap-1 truncate px-1.5 text-xs font-bold" aria-label="切换时间线" />
        }
      >
        <Clapperboard className="size-3.5 shrink-0" />
        <span className="truncate">{active?.title ?? "剪辑时间线"}</span>
        <ChevronDown className="size-3 shrink-0 text-ink-floor" />
      </PopoverTrigger>
      <PopoverContent className="w-64 gap-1 p-1.5" align="start">
        <p className="px-1 pb-1 text-[11px] font-bold text-ink-muted">成片时间线（每条对应一个成片节点）</p>
        {timelines.map((item) => (
          <div key={item.id} className="group flex items-center gap-1 rounded px-1 hover:bg-surface-hover" data-timeline-item={item.id}>
            {renaming?.id === item.id ? (
              <Input
                autoFocus value={renaming.draft} className="h-6 flex-1 text-xs"
                onChange={(e) => setRenaming({ id: item.id, draft: e.target.value })}
                onBlur={commitRename}
                onKeyDown={(e) => { if (e.key === "Enter") commitRename(); if (e.key === "Escape") setRenaming(null); }}
              />
            ) : (
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-1.5 truncate py-1 text-left text-xs text-ink"
                onClick={() => { onSelect(item.id); setOpen(false); }}
              >
                {item.id === activeId ? <Check className="size-3 shrink-0 text-accent-info" /> : <span className="size-3 shrink-0" />}
                <span className="truncate">{item.title}</span>
              </button>
            )}
            {!readOnly ? (
              <span className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100">
                <button type="button" aria-label={`重命名 ${item.title}`} className="grid size-5 place-items-center rounded text-ink-floor hover:text-ink" onClick={() => setRenaming({ id: item.id, draft: item.title })}>
                  <Pencil className="size-3" />
                </button>
                {timelines.length > 1 ? (
                  <button type="button" aria-label={`删除 ${item.title}`} className="grid size-5 place-items-center rounded text-ink-floor hover:text-accent-danger" onClick={() => onDelete?.(item.id)}>
                    <Trash2 className="size-3" />
                  </button>
                ) : null}
              </span>
            ) : null}
          </div>
        ))}
        {!readOnly && onCreate ? (
          <Button type="button" size="sm" variant="outline" className="mt-1 w-full gap-1 text-xs" onClick={() => { onCreate(); setOpen(false); }}>
            <Plus className="size-3" /> 新建成片时间线
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

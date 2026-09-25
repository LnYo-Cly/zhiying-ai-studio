"use client";

import { X } from "lucide-react";
import { useRef, useState, type ComponentType } from "react";

import type { WorkflowNodeKind, WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent } from "@/components/ui/popover";

// LibTV §11.8 "拖到空白释放" quick-connect panel: a small, self-contained
// popover anchored at the release point. It lists the node kinds the source
// can connect to, and lets the parent create + auto-wire the picked node at
// the release coordinate. The component owns no canvas state — it only
// reports the user's pick back through `onPick`, so callers reuse the
// existing `addWorkflowNode` / `connectWorkflowNodes` / snapshot helpers.

export interface QuickConnectOption {
  kind: Exclude<WorkflowNodeKind, "start" | "end">;
  label: string;
  hint: string;
  icon: ComponentType<{ className?: string }>;
  accent: string;
}

export interface NodeQuickConnectPanelProps {
  /** Title of the node the new connection originates from. */
  anchorTitle: string;
  /** Release coordinate in canvas world space. */
  position: WorkflowPoint;
  options: QuickConnectOption[];
  onClose: () => void;
  onPick: (kind: Exclude<WorkflowNodeKind, "start" | "end">) => void;
}

export function NodeQuickConnectPanel({
  anchorTitle,
  position,
  options,
  onClose,
  onPick,
}: NodeQuickConnectPanelProps) {
  const [query, setQuery] = useState("");
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const normalizedQuery = query.trim().toLowerCase();
  const visible = normalizedQuery
    ? options.filter((option) => [option.label, option.hint].some((value) => value.toLowerCase().includes(normalizedQuery)))
    : options;

  return (
    <>
      <span ref={anchorRef} className="absolute block size-0" style={{ left: position.x, top: position.y }} data-quick-connect-anchor aria-hidden="true" />
      <Popover open onOpenChange={(open) => { if (!open) onClose(); }}>
        <PopoverContent
          anchor={anchorRef}
          side="bottom"
          align="start"
          sideOffset={0}
          alignOffset={0}
          initialFocus={false}
          data-quick-connect-panel
          className="w-[220px] gap-0 overflow-hidden rounded-2xl border border-line-strong bg-surface-toolbar p-0 text-ink shadow-pop ring-0"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line-strong px-3 py-2">
            <span className="truncate text-[12px] font-semibold text-ink-soft">
              引用 <span className="text-ink">{anchorTitle}</span> 生成
            </span>
            <button
              type="button"
              className="grid size-6 shrink-0 place-items-center rounded-md text-ink-muted transition hover:bg-surface-hover hover:text-ink"
              onClick={onClose}
              aria-label="关闭快速连接面板"
              title="关闭"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <Command shouldFilter={false} className="rounded-none bg-transparent p-0">
            <div className="flex items-center gap-1 border-b border-line-strong p-2">
              <div className="min-w-0 flex-1">
                <CommandInput value={query} onValueChange={setQuery} placeholder="搜索可接续节点" aria-label="搜索可接续节点" autoFocus className="text-[11px]" />
              </div>
              {query ? (
                <button
                  type="button"
                  className="grid size-4 shrink-0 place-items-center rounded text-ink-muted hover:bg-surface-hover hover:text-ink"
                  onClick={() => setQuery("")}
                  aria-label="清空搜索"
                >
                  <X className="size-3" />
                </button>
              ) : null}
            </div>
            <CommandList className="max-h-[260px] p-1">
              {visible.map((option) => {
                const Icon = option.icon;
                return (
                  <CommandItem
                    key={option.kind}
                    value={option.kind}
                    onSelect={() => onPick(option.kind)}
                    className="w-full gap-2 rounded-lg px-2 py-1.5 transition data-selected:bg-surface-hover data-selected:text-ink-soft [&>svg:last-child]:hidden"
                  >
                    <span className={`grid size-5 shrink-0 place-items-center rounded-md ${option.accent}`}>
                      <Icon className="size-3 text-white" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-medium text-ink-soft">{option.label}</span>
                      <span className="block truncate text-[10px] text-ink-floor">{option.hint}</span>
                    </span>
                  </CommandItem>
                );
              })}
              <CommandEmpty className="py-5 text-[11px] text-ink-floor">没有可接续的节点</CommandEmpty>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </>
  );
}

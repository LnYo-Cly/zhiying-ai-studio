"use client";

import { Search, X } from "lucide-react";
import { useState, type ComponentType } from "react";

import type { WorkflowNodeKind, WorkflowPoint } from "@/lib/zhiying/workflow-model";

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
  /** Release coordinate in canvas world space (already counter-scaled). */
  position: WorkflowPoint;
  /** Current canvas zoom — used to counter-scale the panel like other overlays. */
  zoom: number;
  options: QuickConnectOption[];
  onClose: () => void;
  onPick: (kind: Exclude<WorkflowNodeKind, "start" | "end">) => void;
}

export function NodeQuickConnectPanel({
  anchorTitle,
  position,
  zoom,
  options,
  onClose,
  onPick,
}: NodeQuickConnectPanelProps) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const visible = normalizedQuery
    ? options.filter((option) => [option.label, option.hint].some((value) => value.toLowerCase().includes(normalizedQuery)))
    : options;

  return (
    <div
      className="absolute z-50 w-[220px] overflow-hidden rounded-[16px] border border-line-strong bg-surface-toolbar text-ink shadow-[0_12px_32px_rgba(0,0,0,0.5)]"
      style={{
        left: position.x,
        top: position.y,
        transform: `scale(${1 / zoom})`,
        transformOrigin: "0 0",
      }}
      data-quick-connect-panel
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line-strong px-3 py-2">
        <span className="truncate text-[12px] font-semibold text-ink-soft">
          引用 <span className="text-ink">{anchorTitle}</span> 生成
        </span>
        <button
          type="button"
          className="grid size-6 shrink-0 place-items-center rounded-md text-ink-muted transition hover:bg-surface-hover hover:text-white"
          onClick={onClose}
          aria-label="关闭快速连接面板"
          title="关闭"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="border-b border-line-strong p-2">
        <label className="flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-surface-app px-2 text-ink-muted focus-within:border-line-strong">
          <Search className="size-3.5 shrink-0" />
          <input
            value={query}
            autoFocus
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索可接续节点"
            className="min-w-0 flex-1 bg-transparent text-[11px] text-ink-soft outline-none placeholder:text-ink-floor"
            aria-label="搜索可接续节点"
          />
          {query ? (
            <button
              type="button"
              className="grid size-4 place-items-center rounded text-ink-muted hover:bg-surface-hover hover:text-white"
              onClick={() => setQuery("")}
              aria-label="清空搜索"
            >
              <X className="size-3" />
            </button>
          ) : null}
        </label>
      </div>
      <div className="max-h-[260px] overflow-auto p-1">
        {visible.map((option) => {
          const Icon = option.icon;
          return (
            <button
              key={option.kind}
              type="button"
              className="group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none"
              onClick={() => onPick(option.kind)}
            >
              <span className={`grid size-5 shrink-0 place-items-center rounded-md ${option.accent}`}>
                <Icon className="size-3 text-white" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-medium text-ink-soft">{option.label}</span>
                <span className="block truncate text-[10px] text-ink-floor">{option.hint}</span>
              </span>
            </button>
          );
        })}
        {visible.length === 0 ? (
          <div className="px-3 py-5 text-center text-[11px] text-ink-floor">没有可接续的节点</div>
        ) : null}
      </div>
    </div>
  );
}

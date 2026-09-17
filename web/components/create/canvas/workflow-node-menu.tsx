"use client";

import { History, Plus, Search, Upload, X } from "lucide-react";
import { useMemo, useState } from "react";
import { workflowNodeTemplates, type WorkflowNodeKind, type WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { CANVAS_CREATABLE_NODE_KINDS, nodeKindMeta } from "./canvas-types";

export function WorkflowNodeMenu({
  anchorLabel,
  position,
  zoom,
  onClose,
  onPick,
  onPickResource,
}: {
  anchorLabel: string | null;
  position: WorkflowPoint | null;
  zoom: number;
  onClose: () => void;
  onPick: (kind: Exclude<WorkflowNodeKind, "start" | "end">) => void;
  /** 资源组动作（§三.01 添加资源）。 */
  onPickResource: (action: "upload" | "history") => void;
}) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  // Keep the creation surface explicit and unique. The template registry also
  // contains legacy compatibility entries, which must never leak into menus.
  const visibleTemplates = useMemo(() => CANVAS_CREATABLE_NODE_KINDS
    .map((kind) => workflowNodeTemplates.find((template) => template.kind === kind))
    .filter((template): template is (typeof workflowNodeTemplates)[number] => Boolean(template))
    .filter((template) => !normalizedQuery || `${template.label} ${template.menuHint}`.toLowerCase().includes(normalizedQuery)), [normalizedQuery]);
  const menuStyle = position ? { left: position.x, top: position.y } : { left: 98, top: "30%" };

  return (
    <div
      className="absolute z-50 w-[244px] overflow-hidden rounded-xl border border-line-strong bg-surface-popover/98 text-ink shadow-pop backdrop-blur-xl"
      data-menu
      style={{ ...menuStyle, transform: `scale(${1 / zoom})`, transformOrigin: "0 0" }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line-soft px-3 py-2.5">
        <span className="truncate text-xs font-bold text-ink-soft">{anchorLabel ? `接在 ${anchorLabel} 后` : "添加节点"}</span>
        <button type="button" className="grid size-6 shrink-0 place-items-center rounded text-ink-floor transition hover:bg-surface-hover hover:text-ink" onClick={onClose} aria-label="关闭节点菜单">
          <X className="size-3.5" />
        </button>
      </div>
      <label className="mx-2 mt-2 flex h-8 items-center gap-2 rounded-lg border border-line-soft bg-surface-input px-2 text-ink-floor focus-within:border-line-strong focus-within:text-ink-muted">
        <Search className="size-3.5 shrink-0" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索节点" className="min-w-0 flex-1 bg-transparent text-[11px] text-ink outline-none placeholder:text-ink-floor" aria-label="搜索可添加节点" />
        {query ? <button type="button" className="grid size-4 place-items-center rounded hover:bg-surface-hover hover:text-ink" onClick={() => setQuery("")} aria-label="清空搜索"><X className="size-3" /></button> : null}
      </label>
      <div className="max-h-[308px] overflow-auto p-1">
        {[{ title: "添加节点", templates: visibleTemplates }].map((group) => {
          const templates = group.templates;
          if (templates.length === 0) return null;
          return (
            <div key={group.title} className="py-1">
              <div className="px-2 pb-1 pt-0.5 text-[10px] font-black text-ink-floor">{group.title}</div>
              {templates.map((template) => {
                const meta = nodeKindMeta[template.kind as Exclude<WorkflowNodeKind, "start" | "end">];
                const Icon = meta.icon;
                return (
                  <button
                    type="button"
                    key={template.kind}
                    onClick={() => onPick(template.kind)}
                    className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition hover:bg-surface-card focus-visible:bg-surface-card focus-visible:outline-none"
                  >
                    <span className={`grid size-4 shrink-0 place-items-center rounded ${meta.port}`}>
                      <Icon className="size-2.5 text-white" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-soft">{template.label}</span>
                    <Plus className="size-3 shrink-0 text-ink-floor transition group-hover:text-ink" />
                  </button>
                );
              })}
            </div>
          );
        })}
        <div className="mt-1 border-t border-line-soft py-1">
          <div className="px-2 pb-1 pt-0.5 text-[10px] font-black text-ink-floor">添加资源</div>
          <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition hover:bg-surface-card" onClick={() => onPickResource("upload")}>
            <span className="grid size-4 shrink-0 place-items-center rounded bg-surface-hover text-ink-floor"><Upload className="size-2.5" /></span>
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-soft">上传</span>
          </button>
          <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition hover:bg-surface-card" onClick={() => onPickResource("history")}>
            <span className="grid size-4 shrink-0 place-items-center rounded bg-surface-hover text-ink-floor"><History className="size-2.5" /></span>
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-soft">从生成历史选择</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Inline-editable node title in the external title bar.
 *  Receives `canvasZoom` per LibTV §11.8 so the title stays 13px/20.15px on
 *  screen across 10%~800%. The actual counter-scale is applied by the
 *  title-bar wrapper (single shared transform for icon + title + indicators
 *  so they never drift apart); here the prop is kept on the API for future
 *  per-element calibration and to make the zoom contract explicit. */

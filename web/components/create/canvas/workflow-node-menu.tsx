"use client";

import { useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { workflowNodeTemplates, type WorkflowNodeKind, type WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { nodeKindMeta } from "./canvas-types";

export function WorkflowNodeMenu({
  anchorLabel,
  position,
  zoom,
  onClose,
  onPick,
}: {
  anchorLabel: string | null;
  position: WorkflowPoint | null;
  zoom: number;
  onClose: () => void;
  onPick: (kind: Exclude<WorkflowNodeKind, "start" | "end">) => void;
}) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const menuGroups = [
    { title: "添加节点", kinds: new Set<Exclude<WorkflowNodeKind, "start" | "end">>(["text", "image", "video", "audio", "director", "smart-clip", "frame-analysis"]) },
    { title: "脚本合成", kinds: new Set<Exclude<WorkflowNodeKind, "start" | "end">>(["script", "shot"]) },
  ];
  const visibleTemplates = workflowNodeTemplates.filter((template) => {
    if (!normalizedQuery) return true;
    return [template.label, template.subtitle, template.menuHint].some((value) => value.toLowerCase().includes(normalizedQuery));
  });
  const menuStyle = position ? { left: position.x, top: position.y } : { left: 98, top: "30%" };

  return (
    <div
      className="absolute z-50 w-[236px] overflow-hidden rounded-lg border border-[#3b3e44] bg-surface-popover/98 text-ink shadow-[0_12px_32px_rgba(0,0,0,0.42)] backdrop-blur-xl"
      data-menu
      style={{ ...menuStyle, transform: `scale(${1 / zoom})`, transformOrigin: "0 0" }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#2d3035] px-3 py-2">
        <span className="truncate text-xs font-bold text-ink-soft">{anchorLabel ? `接在 ${anchorLabel} 后` : "添加节点"}</span>
        <button type="button" className="grid size-6 shrink-0 place-items-center rounded text-ink-floor transition hover:bg-surface-hover hover:text-white" onClick={onClose} aria-label="关闭节点菜单" title="关闭">
          <X className="size-3.5" />
        </button>
      </div>
      <div className="border-b border-[#2d3035] p-2">
        <label className="flex h-8 items-center gap-1.5 rounded-md border border-line-soft bg-surface-node px-2 text-ink-floor focus-within:border-line-strong">
          <Search className="size-3.5 shrink-0" />
          <input value={query} autoFocus onChange={(event) => setQuery(event.target.value)} placeholder="搜索角色 / 分镜 / 视频" className="min-w-0 flex-1 bg-transparent text-[11px] text-ink-soft outline-none placeholder:text-ink-floor" aria-label="搜索节点模板" />
          {query ? <button type="button" className="grid size-4 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-white" onClick={() => setQuery("")} aria-label="清空节点搜索"><X className="size-3" /></button> : null}
        </label>
      </div>
      <div className="max-h-[308px] overflow-auto p-1">
        {menuGroups.map((group) => {
          const templates = visibleTemplates.filter((template) => group.kinds.has(template.kind));
          if (templates.length === 0) return null;
          return (
            <div key={group.title} className="py-1">
              <div className="px-2 pb-1 pt-0.5 text-[10px] font-black text-[#70757e]">{group.title}</div>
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
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-ink-soft">{template.label}</span>
                      <span className="block truncate text-[10px] text-ink-floor">{template.menuHint}</span>
                    </span>
                    <Plus className="size-3 shrink-0 text-ink-floor transition group-hover:text-ink" />
                  </button>
                );
              })}
            </div>
          );
        })}
        {visibleTemplates.length === 0 ? <div className="px-3 py-6 text-center text-xs text-ink-floor">没有匹配的节点</div> : null}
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

"use client";

import { History, Plus, Upload, X } from "lucide-react";
import { workflowNodeTemplates, type WorkflowNodeKind, type WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { nodeKindMeta } from "./canvas-types";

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
  // LibTV §三.01：200px 无搜索；「添加节点/添加资源」两组；类型徽章。
  const nodeKinds = new Set<Exclude<WorkflowNodeKind, "start" | "end">>(["text", "image", "video", "audio", "director", "smart-clip", "frame-analysis", "script", "shot"]);
  const visibleTemplates = workflowNodeTemplates.filter((template) => nodeKinds.has(template.kind));
  const badges: Partial<Record<Exclude<WorkflowNodeKind, "start" | "end">, { text: string; className: string }>> = {
    "smart-clip": { text: "Beta", className: "border-amber-400/40 bg-accent-warning/10 text-accent-warning" },
    director: { text: "NEW", className: "border-accent-info/40 bg-accent-info/10 text-accent-info" },
  };
  const menuStyle = position ? { left: position.x, top: position.y } : { left: 98, top: "30%" };

  return (
    <div
      className="absolute z-50 w-[200px] overflow-hidden rounded-lg border border-line bg-surface-popover/98 text-ink shadow-pop backdrop-blur-xl"
      data-menu
      style={{ ...menuStyle, transform: `scale(${1 / zoom})`, transformOrigin: "0 0" }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#2d3035] px-3 py-2">
        <span className="truncate text-xs font-bold text-ink-soft">{anchorLabel ? `接在 ${anchorLabel} 后` : "添加节点"}</span>
        <button type="button" className="grid size-6 shrink-0 place-items-center rounded text-ink-floor transition hover:bg-surface-hover hover:text-ink" onClick={onClose} aria-label="关闭节点菜单">
          <X className="size-3.5" />
        </button>
      </div>
      <div className="max-h-[308px] overflow-auto p-1">
        {[{ title: "添加节点", templates: visibleTemplates }].map((group) => {
          const templates = group.templates;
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
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-soft">{template.label}</span>
                    {(() => { const badge = badges[template.kind as Exclude<WorkflowNodeKind, "start" | "end">]; return badge ? <span className={`shrink-0 rounded border px-1 text-[9px] font-bold leading-4 ${badge.className}`}>{badge.text}</span> : null; })()}
                    <Plus className="size-3 shrink-0 text-ink-floor transition group-hover:text-ink" />
                  </button>
                );
              })}
            </div>
          );
        })}
        <div className="mt-1 border-t border-line-soft py-1">
          <div className="px-2 pb-1 pt-0.5 text-[10px] font-black text-[#70757e]">添加资源</div>
          <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition hover:bg-surface-card" onClick={() => onPickResource("upload")}>
            <span className="grid size-4 shrink-0 place-items-center rounded bg-surface-hover text-ink-floor"><Upload className="size-2.5" /></span>
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-soft">上传</span>
          </button>
          <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition hover:bg-surface-card" onClick={() => onPickResource("history")}>
            <span className="grid size-4 shrink-0 place-items-center rounded bg-surface-hover text-ink-floor"><History className="size-2.5" /></span>
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-soft">从生成历史选择</span>
            <span className="shrink-0 rounded border border-emerald-400/40 bg-accent-success/10 px-1 text-[9px] font-bold leading-4 text-accent-success">NEW</span>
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

"use client";

import { useEffect, useState } from "react";
import { Download, Pencil } from "lucide-react";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";

export function NodeTitleDisplay({
  nodeId,
  title,
  onRename,
  meta,
}: {
  nodeId: WorkflowNodeId;
  title: string;
  onRename: (id: WorkflowNodeId, title: string) => void;
  /** 可选副标（如 1620×1080） */
  meta?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);

  useEffect(() => { setDraft(title); }, [title]);

  function commit() {
    setEditing(false);
    const next = draft.trim() || title;
    if (next !== title) onRename(nodeId, next);
    else setDraft(title);
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") commit();
          if (e.key === "Escape") { setDraft(title); setEditing(false); }
        }}
        onPointerDown={(e) => e.stopPropagation()}
        className="min-w-0 flex-1 truncate rounded bg-surface-node px-1 text-[11px] text-ink outline-none ring-1 ring-line-strong"
        aria-label="节点名称"
      />
    );
  }

  return (
    <span className="flex min-w-0 flex-1 items-center gap-1.5">
      <span
        className="min-w-0 cursor-default truncate text-[13px] leading-[20px] text-ink-muted opacity-[0.78]"
        onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}
        title={title}
      >
        {title}
      </span>
      {meta ? <span className="shrink-0 text-[11px] tabular-nums text-ink-floor opacity-[0.78]">{meta}</span> : null}
      {/* 可发现的单击重命名入口（D）：铅笔仅 hover/聚焦显现，双击文本仍可进编辑。 */}
      <button
        type="button"
        className="grid size-4 shrink-0 place-items-center rounded text-ink-floor opacity-0 transition-opacity hover:text-ink focus-visible:opacity-100 group-hover/node:opacity-100"
        aria-label="重命名节点"
        title="重命名"
        onClick={(e) => { e.stopPropagation(); setEditing(true); }}
        onDoubleClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <Pencil className="size-3" aria-hidden="true" />
      </button>
    </span>
  );
}

export function TextNodeContentToolbar({
  onDownload,
}: {
  onDownload: () => void;
}) {
  return (
    <div className="absolute left-1/2 top-0 z-40 h-0 w-0" data-node-floating-ui>
      <div
        data-text-content-toolbar
        className="absolute left-[-20px] top-[-56px] grid size-10 place-items-center rounded-[10px] border border-line-strong bg-surface-toolbar shadow-card"
        style={{ transform: "scale(var(--canvas-inv-zoom, 1))", transformOrigin: "center bottom" }}
        role="toolbar"
        aria-label="文本内容工具条"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="grid size-8 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover hover:text-ink"
          aria-label="下载内容"
          title="下载内容"
          onClick={(event) => {
            event.stopPropagation();
            onDownload();
          }}
        >
          <Download className="size-4" />
        </button>
      </div>
    </div>
  );
}

export function TextNodeResizeHandle({ onPointerDown }: { onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => void }) {
  return (
    <button
      type="button"
      data-node-resize-handle
      className="nodrag nopan nowheel absolute bottom-0.5 right-0.5 z-50 grid size-7 touch-none cursor-nwse-resize select-none place-items-center rounded-sm bg-transparent text-ink-floor transition-colors hover:text-ink-muted"
      aria-label="调整文本节点大小"
      title="调整文本节点大小"
      onPointerDown={onPointerDown}
      onClick={(event) => event.stopPropagation()}
    >
      <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
        <path d="M4 12 12 4M8 13 13 8M11 14 14 11" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
      </svg>
    </button>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";

export function NodeTitleDisplay({
  nodeId,
  title,
  onRename,
  canvasZoom,
}: {
  nodeId: WorkflowNodeId;
  title: string;
  onRename: (id: WorkflowNodeId, title: string) => void;
  canvasZoom: number;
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
        className="min-w-0 flex-1 truncate rounded bg-surface-node px-1 text-[11px] text-[#f1f1f2] outline-none ring-1 ring-[#565b64]"
        aria-label="节点名称"
      />
    );
  }

  return (
    <span
      className="min-w-0 flex-1 cursor-text truncate text-[13px] leading-[20.15px] text-[#919191] hover:text-[#c5c5c5]"
      onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}
      title={`${title}（缩放 ${Math.round(canvasZoom * 100)}%）`}
    >
      {title}
    </span>
  );
}

export function TextNodeContentToolbar({
  canvasZoom,
  onDownload,
}: {
  canvasZoom: number;
  onDownload: () => void;
}) {
  const safeZoom = canvasZoom > 0 ? canvasZoom : 1;
  return (
    <div className="absolute left-1/2 top-[-56px] z-40 h-0 w-0" data-node-floating-ui>
      <div
        data-text-content-toolbar
        className="absolute left-[-20px] top-0 grid size-10 place-items-center rounded-[10px] border border-line-strong bg-surface-toolbar shadow-[0_4px_10px_rgba(0,0,0,0.12)]"
        style={{ transform: `scale(${1 / safeZoom})`, transformOrigin: "center top" }}
        role="toolbar"
        aria-label="文本内容工具条"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="grid size-8 place-items-center rounded-lg text-[#919191] transition hover:bg-[#363636] hover:text-white"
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
      className="nodrag nopan nowheel absolute bottom-1 right-1 z-50 grid size-4 touch-none cursor-nwse-resize select-none place-items-center rounded-sm bg-transparent text-[#525252] transition-colors hover:text-[#919191]"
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

"use client";

import { useEffect, useState } from "react";
import {
  Brush,
  Download,
  Expand,
  Film,
  Frame,
  Highlighter,
  Maximize2,
  RectangleHorizontal,
  RectangleVertical,
  Sparkles,
  Square,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { NodeRefineAction } from "./node-refine-actions";

export function NodeTitleDisplay({
  nodeId,
  title,
  onRename,
  canvasZoom,
  meta,
}: {
  nodeId: WorkflowNodeId;
  title: string;
  onRename: (id: WorkflowNodeId, title: string) => void;
  canvasZoom: number;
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
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <span
        className="min-w-0 cursor-text truncate text-[13px] leading-[20.15px] text-ink-muted underline decoration-dashed decoration-ink-floor/60 underline-offset-4 hover:text-ink"
        onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}
        title={`${title}（缩放 ${Math.round(canvasZoom * 100)}%）`}
      >
        {title}
      </span>
      {meta ? <span className="shrink-0 text-[11px] tabular-nums text-ink-floor">{meta}</span> : null}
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
        className="absolute left-[-20px] top-0 grid size-10 place-items-center rounded-[10px] border border-line-strong bg-surface-toolbar shadow-card"
        style={{ transform: `scale(${1 / safeZoom})`, transformOrigin: "center top" }}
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

/** LibTV §11.21 / 截图 20：有内容视频/图片选中时，宽于节点、居中的浮动顶栏。 */
export function MediaNodeContentToolbar({
  kind,
  canvasZoom,
  refineActions,
  onAction,
}: {
  kind: "image" | "video";
  canvasZoom: number;
  /** G11 节点级 refine 动作（refine:* id，注册表 node-refine-actions.ts） */
  refineActions?: NodeRefineAction[];
  onAction: (action: string) => void;
}) {
  const safeZoom = canvasZoom > 0 ? canvasZoom : 1;
  const items = kind === "video"
    ? [
        { id: "download", label: "下载", icon: Download, iconOnly: true },
        { id: "expand", label: "全屏", icon: Maximize2, iconOnly: true },
      ]
    : [
        { id: "inpaint", label: "局部重绘", icon: Brush },
        { id: "hd", label: "高清", icon: Highlighter },
        { id: "vary", label: "变体", icon: Sparkles },
        { id: "download", label: "下载", icon: Download, iconOnly: true },
        { id: "expand", label: "展开", icon: Expand, iconOnly: true },
      ];

  return (
    <div className="pointer-events-none absolute left-1/2 top-0 z-40 h-0 w-0" data-node-floating-ui data-media-content-toolbar>
      <div
        className="pointer-events-auto absolute left-1/2 top-[-58px] flex items-center gap-0.5 rounded-[12px] border border-line-strong bg-surface-toolbar px-1.5 py-1 shadow-card"
        style={{ transform: `translateX(-50%) scale(${1 / safeZoom})`, transformOrigin: "center bottom" }}
        role="toolbar"
        aria-label={kind === "video" ? "视频内容工具条" : "图片内容工具条"}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-ink transition hover:bg-surface-hover ${item.iconOnly ? "w-8 justify-center px-0" : ""}`}
              aria-label={item.label}
              title={item.label}
              onClick={(event) => {
                event.stopPropagation();
                onAction(item.id);
              }}
            >
              <Icon className="size-3.5 shrink-0 opacity-90" />
              {item.iconOnly ? null : <span className="whitespace-nowrap">{item.label}</span>}
            </button>
          );
        })}
        {refineActions?.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.id}
              type="button"
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-ink transition hover:bg-surface-hover"
              aria-label={action.label}
              title={action.hint ?? action.label}
              onClick={(event) => {
                event.stopPropagation();
                onAction(action.id);
              }}
            >
              <Icon className="size-3.5 shrink-0 opacity-90" />
              <span className="whitespace-nowrap">{action.label}</span>
            </button>
          );
        })}
        {kind === "image" ? <OutpaintMenu onMode={(mode) => onAction(`outpaint|${mode}`)} /> : null}
      </div>
    </div>
  );
}

const OUTPAINT_MODES = [
  { mode: "expand-4", label: "四向扩展", icon: Frame },
  { mode: "16:9", label: "横屏 16:9", icon: RectangleHorizontal },
  { mode: "9:16", label: "竖屏 9:16", icon: RectangleVertical },
  { mode: "1:1", label: "方形 1:1", icon: Square },
  { mode: "21:9", label: "宽幅 21:9", icon: Film },
] as const;

/** 扩图菜单：Popover 选目标布局，点击即回调并关闭。 */
function OutpaintMenu({ onMode }: { onMode: (mode: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-ink transition hover:bg-surface-hover"
        aria-label="扩图"
        title="扩图"
      >
        <Frame className="size-3.5 shrink-0 opacity-90" />
        <span className="whitespace-nowrap">扩图</span>
      </PopoverTrigger>
      <PopoverContent className="w-36 p-1" align="center">
        {OUTPAINT_MODES.map(({ mode, label, icon: Icon }) => (
          <button
            key={mode}
            type="button"
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] text-ink transition hover:bg-surface-hover"
            onClick={() => {
              setOpen(false);
              onMode(mode);
            }}
          >
            <Icon className="size-3.5 text-ink-muted" aria-hidden />
            {label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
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

"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Download, Maximize2, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { SHOT_PROGRESS_LABELS, type ShotClaim } from "@/lib/zhiying/shot-claim";
import { TextFontToolbar } from "./text-font-toolbar";

/** 草稿视频节点标题行紧凑徽标（双主题语义色，高辨识低干扰）。 */
export function NodeDraftBadge() {
  return (
    <Badge
      variant="outline"
      data-node-draft-badge
      title="草稿试拍结果（可在节点内一键升级正片）"
      className="h-4 shrink-0 border-accent-warning/40 bg-accent-warning-tint px-1.5 text-[11px] font-semibold leading-none text-accent-warning"
    >
      草稿
    </Badge>
  );
}

export function NodeTitleDisplay({
  nodeId,
  title,
  onRename,
  meta,
  active,
  claim,
  draft: isDraft = false,
}: {
  nodeId: WorkflowNodeId;
  title: string;
  onRename: (id: WorkflowNodeId, title: string) => void;
  /** 可选副标（如 1620×1080） */
  meta?: string;
  /** 选中/聚焦/连线目标时标题全不透明，否则 0.78。 */
  active?: boolean;
  /** C4 镜头认领：有认领时在旁标渲染 @成员 · 进度 胶囊。 */
  claim?: ShotClaim | null;
  /** G14 草稿试拍结果：标题旁渲染紧凑「草稿」徽标。 */
  draft?: boolean;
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
        className="h-6 min-w-20 max-w-[190px] flex-1 truncate rounded-md border border-line-strong bg-surface-toolbar px-1.5 text-xs font-medium shadow-sm outline-none focus:border-canvas-emphasis"
        style={{ color: "var(--canvas-node-text)" }}
        onFocus={(e) => e.currentTarget.select()}
        aria-label="节点名称"
      />
    );
  }

  return (
    <span className="flex min-w-0 flex-1 items-center gap-1">
      <span
        className="min-w-0 cursor-default truncate text-xs font-medium"
        style={{ opacity: active ? 1 : 0.78 }}
        onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}
        title={title}
      >
        {title}
      </span>
      {isDraft ? <NodeDraftBadge /> : null}
      {meta ? <span className="shrink-0 whitespace-nowrap text-[11px] font-medium tabular-nums" style={{ color: "var(--canvas-node-muted)" }}>{meta}</span> : null}
      {claim ? (
        <span
          data-node-shot-claim
          className="max-w-24 shrink-0 truncate whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-semibold"
          style={{ background: "color-mix(in oklch, var(--canvas-status-loading) 18%, transparent)", color: "var(--canvas-node-text)" }}
          title={`镜头认领：${claim.assigneeName ? `@${claim.assigneeName} · ` : ""}${SHOT_PROGRESS_LABELS[claim.status]}`}
        >
          {claim.assigneeName ? `@${claim.assigneeName} · ` : ""}{SHOT_PROGRESS_LABELS[claim.status]}
        </span>
      ) : null}
      {/* 铅笔常显（hover 加亮），双击文本仍可进编辑。 */}
      <button
        type="button"
        className="group grid size-4 shrink-0 place-items-center rounded text-ink-floor transition-colors hover:text-ink focus-visible:opacity-100"
        aria-label="重命名节点"
        title="重命名"
        onClick={(e) => { e.stopPropagation(); setEditing(true); }}
        onDoubleClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <Pencil className="size-2.5 opacity-55 transition-opacity group-hover:opacity-100" aria-hidden="true" />
      </button>
    </span>
  );
}

const STATUS_BADGE = {
  loading: { label: "生成中", var: "--canvas-status-loading", aria: "生成中" },
  success: { label: "完成", var: "--canvas-status-success", aria: "生成完成" },
  error: { label: "失败", var: "--canvas-status-error", aria: "生成失败" },
} as const;

export type NodeStatusBadgeStatus = keyof typeof STATUS_BADGE;

/** 卡内左上状态徽标（磨砂托底保证叠在明暗素材上均清晰可读；success 挂载后 2s 淡出）。 */
export function NodeStatusBadge({ status }: { status: NodeStatusBadgeStatus }) {
  const meta = STATUS_BADGE[status];
  return (
    <div
      className="pointer-events-none absolute left-2 top-2 z-20 flex items-center gap-1 rounded-full border px-2 py-0.5 shadow-sm backdrop-blur-sm"
      data-node-status={status}
      style={{
        background: `color-mix(in srgb, var(--color-surface-toolbar) 86%, var(${meta.var}) 14%)`,
        borderColor: `color-mix(in srgb, var(${meta.var}) 38%, var(--color-line-soft))`,
        color: `var(${meta.var})`,
        ...(status === "success" ? { animation: "canvas-status-success-fade 2s ease-out forwards" } : {}),
      }}
      aria-label={meta.aria}
    >
      {status === "loading"
        ? <span className="size-1.5 animate-pulse rounded-full" style={{ background: `var(${meta.var})` }} />
        : status === "error"
          ? <AlertCircle className="size-3" strokeWidth={2} />
          : <CheckCircle2 className="size-3" strokeWidth={2} />}
      <span className="text-[11px] font-medium leading-none">{meta.label}</span>
    </div>
  );
}

export function TextNodeContentToolbar({
  nodeId,
  fontSize,
  locked,
  onDownload,
  onExpand,
}: {
  /** Y11a K5：字号增减走节点数据写回通道；不传则只渲染原有下载/放大。 */
  nodeId?: WorkflowNodeId;
  fontSize?: number;
  /** 节点锁定态：禁止改字号（与画布锁定防误改一致）。 */
  locked?: boolean;
  onDownload: () => void;
  onExpand?: () => void;
}) {
  return (
    <div className="absolute left-1/2 top-0 z-40 h-0 w-0" data-node-floating-ui>
      <div
        data-text-content-toolbar
        className="pointer-events-auto absolute left-[-40px] top-[-70px] flex h-10 items-center justify-center gap-1 rounded-xl border border-line-strong bg-surface-toolbar px-1 shadow-card"
        style={{ transform: "scale(var(--canvas-inv-zoom, 1))", transformOrigin: "center bottom" }}
        role="toolbar"
        aria-label="文本内容工具条"
        onPointerDown={(event) => event.stopPropagation()}
      >
        {nodeId ? <><TextFontToolbar nodeId={nodeId} current={fontSize} disabled={locked} /><span className="mx-0.5 h-5 w-px bg-line-soft" aria-hidden /></> : null}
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
        {onExpand ? (
          <button
            type="button"
            className="grid size-8 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover hover:text-ink"
            aria-label="放大编辑"
            title="放大编辑"
            onClick={(event) => {
              event.stopPropagation();
              onExpand();
            }}
          >
            <Maximize2 className="size-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** 文本卡底放大编辑入口：调用方按有内容非编辑态渲染。 */
export function TextZoomEditButton({ onExpand }: { onExpand: () => void }) {
  return (
    <button
      type="button"
      data-text-zoom-edit
      aria-label="放大编辑"
      onClick={(event) => { event.stopPropagation(); onExpand(); }}
      className="absolute bottom-2 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-lg border border-line-soft bg-surface-toolbar/95 px-2.5 py-1 text-xs text-ink-soft shadow-card backdrop-blur-sm transition hover:border-line hover:bg-surface-hover hover:text-ink"
    >
      <Maximize2 className="size-3.5" />放大编辑
    </button>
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

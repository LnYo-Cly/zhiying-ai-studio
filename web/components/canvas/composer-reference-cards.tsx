"use client";

import { ArrowUpToLine, ChevronLeft, ChevronRight, GripVertical, X } from "lucide-react";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { ComposerReference } from "@/lib/zhiying/studio-agent/types";
import { formatRefRankBadge, moveByDelta, moveToFront, reorderList } from "./reference-order-utils";
import { useAssetDeliveryPreviewUrl } from "./use-asset-delivery-preview";

export type ComposerReferenceCard = ComposerReference & {
  sourceTitle: string;
  sourceKindLabel: string;
  /** I 引用语法：prompt 行内 token 全文（图片1/文本1…），按源 produces + 类型内序号。 */
  tokenLabel?: string;
  /** 源节点产出资源类型（produces）；autolink 与 token 标签共用这一个分类真源。 */
  resourceKind?: string;
  /** 卡片角标短形（图1/文1…），与 tokenLabel 序号一致。 */
  badgeLabel?: string;
  previewUrl?: string;
  /** 缩略图对应的资产 id：previewUrl 是时效签名地址，过期经它续签（缺失时由 URL 反推）。 */
  previewAssetId?: string;
  /** 文本类引用的 1–2 行内容摘要。 */
  textPreview?: string;
  /** 媒体类引用的时长文案（视频=生成设定秒数，音频=实测毫秒）。 */
  durationLabel?: string;
  /** LibTV1.5 素材职责标注（目标视频节点 content.references[].note 注入）。 */
  note?: string;
  /** 源节点 kind 原值（素材摘要需按 kind 特判时用，如 skill 快照正文）。 */
  nodeKind?: string;
};

export type ComposerMark = { id: string; referenceId: string; x: number; y: number; w: number; h: number };

type ReorderHandle = {
  isDragging: boolean;
  isDragOver: boolean;
  onDragStart: () => void;
  onDragOver: () => void;
  onDragLeave: () => void;
  onDrop: (fromIndex: number) => void;
  onDragEnd: () => void;
  onMoveFront: () => void;
  onMoveDelta: (delta: number) => void;
};

export function ComposerReferenceCards({
  references, marks = [], markMode = false, projectId, onRemove, onMarksChange, onFocus, onReorder,
}: {
  references: ComposerReferenceCard[];
  marks?: ComposerMark[];
  markMode?: boolean;
  /** 续签 projectId：引用卡缩略图的签名地址过期后经它换发。 */
  projectId?: string;
  onRemove: (edgeId: string) => void;
  onMarksChange?: (marks: ComposerMark[]) => void;
  /** I 引用语法：点卡片高亮对应上游节点与边（与行内 token 同一交互）。 */
  onFocus?: (reference: ComposerReferenceCard) => void;
  /** 多参考图拖拽/快捷排序回调：返回重排后的完整参考列表（可选，兼容既有调用方）。 */
  onReorder?: (nextReferences: ComposerReferenceCard[]) => void;
}) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  if (!references.length) return null;
  const canReorder = Boolean(onReorder) && references.length > 1 && !markMode;
  return (
    <div className="flex min-h-[60px] items-center gap-2 overflow-x-auto px-2 pb-1 pt-2" aria-label="引用节点">
      {references.map((reference, index) => (
        <ReferenceThumb
          key={reference.edgeId ?? reference.referenceId}
          reference={reference}
          index={index}
          total={references.length}
          marks={marks.filter((mark) => mark.referenceId === reference.referenceId)}
          markMode={markMode}
          projectId={projectId}
          onRemove={onRemove}
          onMarksChange={onMarksChange}
          allMarks={marks}
          onFocus={onFocus}
          reorder={canReorder && onReorder ? {
            isDragging: dragIndex === index,
            isDragOver: overIndex === index && dragIndex !== null && dragIndex !== index,
            onDragStart: () => setDragIndex(index),
            onDragOver: () => { if (overIndex !== index) setOverIndex(index); },
            onDragLeave: () => { if (overIndex === index) setOverIndex(null); },
            onDrop: (fromIndex) => {
              setDragIndex(null);
              setOverIndex(null);
              if (fromIndex >= 0 && fromIndex !== index) onReorder(reorderList(references, fromIndex, index));
            },
            onDragEnd: () => { setDragIndex(null); setOverIndex(null); },
            onMoveFront: () => onReorder(moveToFront(references, index)),
            onMoveDelta: (delta) => onReorder(moveByDelta(references, index, delta)),
          } : undefined}
        />
      ))}
    </div>
  );
}

const ORDER_BTN_CLS = "grid size-4 place-items-center rounded-full text-ink-muted hover:bg-surface-hover hover:text-ink";

function ReferenceThumb({
  reference, index, total, reorder, marks, allMarks, markMode, projectId, onRemove, onMarksChange, onFocus,
}: {
  reference: ComposerReferenceCard;
  index: number;
  total: number;
  reorder?: ReorderHandle;
  marks: ComposerMark[];
  allMarks: ComposerMark[];
  markMode: boolean;
  projectId?: string;
  onRemove: (edgeId: string) => void;
  onMarksChange?: (marks: ComposerMark[]) => void;
  onFocus?: (reference: ComposerReferenceCard) => void;
}) {
  const delivery = useAssetDeliveryPreviewUrl(projectId, reference.previewAssetId, reference.previewUrl ?? "");
  const thumbUrl = delivery.failed ? "" : delivery.src;
  const boxRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x0: number; y0: number } | null>(null);
  const [draft, setDraft] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  function norm(event: ReactPointerEvent) {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!markMode || !onMarksChange) return;
    event.preventDefault();
    event.stopPropagation();
    const point = norm(event);
    dragRef.current = { x0: point.x, y0: point.y };
    setDraft({ x: point.x, y: point.y, w: 0, h: 0 });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    const point = norm(event);
    const x = Math.min(dragRef.current.x0, point.x);
    const y = Math.min(dragRef.current.y0, point.y);
    setDraft({ x, y, w: Math.abs(point.x - dragRef.current.x0), h: Math.abs(point.y - dragRef.current.y0) });
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current || !onMarksChange) return;
    const point = norm(event);
    const x = Math.min(dragRef.current.x0, point.x);
    const y = Math.min(dragRef.current.y0, point.y);
    const w = Math.abs(point.x - dragRef.current.x0);
    const h = Math.abs(point.y - dragRef.current.y0);
    dragRef.current = null;
    setDraft(null);
    if (w < 0.04 || h < 0.04) return;
    onMarksChange([
      ...allMarks,
      { id: `mark_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, referenceId: reference.referenceId, x, y, w, h },
    ]);
  }

  const isTextRef = !thumbUrl && !reference.previewAssetId && reference.textPreview !== undefined;
  const rankBadge = formatRefRankBadge(index);
  const canReorder = Boolean(reorder);

  return (
    <div
      draggable={canReorder}
      onDragStart={(e) => {
        if (!reorder) return;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", String(index));
        reorder.onDragStart();
      }}
      onDragOver={(e) => { if (!reorder) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; reorder.onDragOver(); }}
      onDragLeave={reorder?.onDragLeave}
      onDrop={(e) => {
        if (!reorder) return;
        e.preventDefault();
        const from = Number(e.dataTransfer.getData("text/plain"));
        reorder.onDrop(Number.isFinite(from) ? from : -1);
      }}
      onDragEnd={reorder?.onDragEnd}
      className={`group/reference relative h-14 shrink-0 rounded-[12px] border bg-surface-popover p-1 outline-none transition-[border-color,background-color,transform,opacity] duration-150 focus-within:border-ink-muted ${
        isTextRef ? "w-32" : rankBadge.isPrimary ? "w-[74px]" : "w-14"
      } ${rankBadge.isPrimary ? "border-canvas-emphasis/55 hover:border-canvas-emphasis" : "border-line-strong hover:border-ink-floor"} ${
        markMode ? "cursor-crosshair ring-1 ring-accent-info/50" : canReorder ? "cursor-grab active:cursor-grabbing" : ""
      } ${reorder?.isDragging ? "opacity-50" : ""} ${reorder?.isDragOver ? "scale-[1.03] border-accent-info ring-2 ring-accent-info/70" : ""}`}
      title={`@${reference.tokenLabel ?? `${reference.sourceKindLabel}${reference.ordinal}`} · ${rankBadge.label} · ${reference.sourceTitle}${reference.durationLabel ? ` · ${reference.durationLabel}` : ""}${reference.note ? ` · ${reference.note}` : ""}`}
      data-reference-card={reference.referenceId}
      data-edge-id={reference.edgeId}
      data-source-node-id={reference.sourceNodeId}
      data-ref-rank={rankBadge.rank}
      data-ref-primary={rankBadge.isPrimary ? "true" : undefined}
      onClick={() => onFocus?.(reference)}
      onKeyDown={(event) => { if (event.key === "Enter") onFocus?.(reference); }}
      role={onFocus ? "button" : undefined}
      tabIndex={onFocus ? 0 : undefined}
    >
      <div
        ref={boxRef}
        className="relative grid size-full place-items-center overflow-hidden rounded-[8px] bg-surface-node text-[10px] text-ink-muted shadow-[inset_0_0_0_1px_rgba(255,255,255,.04)]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        {thumbUrl ? (
          <img src={thumbUrl} alt="" className="pointer-events-none absolute inset-0 size-full object-cover" draggable={false} onLoad={delivery.onLoad} onError={delivery.onError} />
        ) : isTextRef ? (
          <p className="pointer-events-none line-clamp-2 w-full px-1.5 text-left text-[10px] leading-3 text-ink-soft" data-reference-text-preview>{reference.textPreview}</p>
        ) : (
          <span aria-hidden="true">{reference.sourceKindLabel.slice(0, 2)}</span>
        )}
        {reference.durationLabel ? (
          <span className="pointer-events-none absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[9px] tabular-nums leading-3 text-white/90" data-reference-duration>{reference.durationLabel}</span>
        ) : null}
        {marks.map((mark) => (
          <span key={mark.id} className="absolute border border-accent-info/90 bg-accent-info/20" style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%`, width: `${mark.w * 100}%`, height: `${mark.h * 100}%` }}>
            {onMarksChange ? (
              <button type="button" className="absolute -right-1 -top-1 grid size-3 place-items-center rounded-full bg-black/70 text-[8px] text-white" aria-label="删除标记" onClick={(e) => { e.stopPropagation(); onMarksChange(allMarks.filter((item) => item.id !== mark.id)); }}>×</button>
            ) : null}
          </span>
        ))}
        {draft ? (
          <span className="pointer-events-none absolute border border-dashed border-accent-info/70 bg-accent-info/15" style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%` }} />
        ) : null}
      </div>
      <span
        className={`pointer-events-none absolute left-1 top-1 inline-flex h-[15px] items-center gap-0.5 rounded-full px-1 text-[9px] font-bold tabular-nums leading-none shadow-xs ${rankBadge.isPrimary ? "bg-canvas-emphasis text-canvas-emphasis-foreground" : "bg-black/70 text-white/90"}`}
        data-ref-rank-badge={rankBadge.rank}
      >
        {canReorder ? <GripVertical className="size-2.5 opacity-70" aria-hidden="true" /> : null}
        {rankBadge.label}
      </span>
      {reference.badgeLabel ? (
        <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/65 px-1 text-[9px] tabular-nums leading-3 text-white/85">{reference.badgeLabel}</span>
      ) : null}
      {reorder ? (
        <div
          className="absolute -bottom-1.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-line-strong bg-surface-deep/95 px-1 py-0.5 opacity-0 shadow-xs transition-opacity duration-150 group-hover/reference:opacity-100 group-focus-within/reference:opacity-100"
          data-ref-order-controls
          onClick={(e) => e.stopPropagation()}
        >
          {index > 0 ? <button type="button" className={ORDER_BTN_CLS} aria-label="设为首图" title="设为首图" data-ref-move-front={reference.referenceId} onClick={reorder.onMoveFront}><ArrowUpToLine className="size-2.5" aria-hidden="true" /></button> : null}
          {index > 0 ? <button type="button" className={ORDER_BTN_CLS} aria-label="左移" title="左移" data-ref-move-left={reference.referenceId} onClick={() => reorder.onMoveDelta(-1)}><ChevronLeft className="size-2.5" aria-hidden="true" /></button> : null}
          {index < total - 1 ? <button type="button" className={ORDER_BTN_CLS} aria-label="右移" title="右移" data-ref-move-right={reference.referenceId} onClick={() => reorder.onMoveDelta(1)}><ChevronRight className="size-2.5" aria-hidden="true" /></button> : null}
        </div>
      ) : null}
      <button
        type="button"
        className="absolute -right-1.5 -top-1.5 grid size-6 scale-75 place-items-center rounded-full border border-line-strong bg-surface-deep text-ink-muted opacity-0 transition-[opacity,scale,background-color] duration-150 group-hover/reference:scale-100 group-hover/reference:opacity-100 focus-visible:scale-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96]"
        aria-label={`移除引用 ${reference.tokenLabel ?? reference.ordinal}`}
        onClick={(event) => { event.stopPropagation(); if (reference.edgeId) onRemove(reference.edgeId); }}
      >
        <X className="size-3" strokeWidth={1.7} />
      </button>
    </div>
  );
}

"use client";

import { useState } from "react";
import { ArrowUpToLine, ChevronLeft, ChevronRight, GripVertical, X } from "lucide-react";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";
import { formatRefRankBadge, moveByDelta, moveToFront, reorderList } from "@/components/canvas/reference-order-utils";

export interface SortableRefItem {
  id: string;
  label: string;
  thumbnailUrl?: string;
  title?: string;
  removeAriaLabel: string;
}

/**
 * 可拖拽排序的参考图 Chip 列表：
 * - index 0 展示高对比「#1 首参考」徽标，其余展示「#2」「#3」；
 * - ≥2 项时启用 HTML5 拖拽排序 + 悬浮/聚焦快捷按钮（设为首图 / 左移 / 右移）。
 */
export function SortableRefChips({
  items,
  tone,
  onReorder,
  onRemove,
}: {
  items: SortableRefItem[];
  tone: "violet" | "info";
  onReorder?: (nextIds: string[]) => void;
  onRemove: (id: string) => void;
}) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const canReorder = Boolean(onReorder) && items.length > 1;
  const ids = items.map((item) => item.id);

  const chipTone = tone === "violet"
    ? "border-violet-400/35 bg-violet-400/10 text-violet-600 dark:text-violet-300"
    : "border-accent-info/35 bg-accent-info/10 text-accent-info";

  return (
    <>
      {items.map((item, index) => {
        const badge = formatRefRankBadge(index);
        const isDragging = dragIndex === index;
        const isOver = overIndex === index && dragIndex !== null && dragIndex !== index;

        return (
          <div
            key={item.id}
            draggable={canReorder}
            onDragStart={(e) => {
              if (!canReorder) return;
              setDragIndex(index);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", String(index));
            }}
            onDragOver={(e) => {
              if (!canReorder) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (overIndex !== index) setOverIndex(index);
            }}
            onDragLeave={() => { if (overIndex === index) setOverIndex(null); }}
            onDrop={(e) => {
              if (!canReorder || !onReorder) return;
              e.preventDefault();
              const raw = e.dataTransfer.getData("text/plain");
              const from = dragIndex ?? (raw ? Number(raw) : -1);
              setDragIndex(null);
              setOverIndex(null);
              if (from >= 0 && from !== index) onReorder(reorderList(ids, from, index));
            }}
            onDragEnd={() => { setDragIndex(null); setOverIndex(null); }}
            title={item.title ?? item.label}
            data-sortable-ref={item.id}
            data-ref-rank={badge.rank}
            data-ref-primary={badge.isPrimary ? "true" : undefined}
            className={`group/chip inline-flex items-center gap-1 rounded-full border py-0.5 pl-1.5 pr-1 text-[11px] font-semibold transition ${chipTone} ${
              canReorder ? "cursor-grab active:cursor-grabbing" : ""
            } ${badge.isPrimary ? "ring-1 ring-canvas-emphasis/35" : ""} ${
              isDragging ? "opacity-50" : ""
            } ${isOver ? "ring-2 ring-accent-info scale-[1.03]" : ""}`}
          >
            {canReorder ? (
              <GripVertical className="size-2.5 shrink-0 opacity-45 group-hover/chip:opacity-90" aria-hidden="true" />
            ) : null}
            <span
              className={`shrink-0 rounded-full px-1 py-px text-[11px] font-bold leading-tight tabular-nums ${
                badge.isPrimary
                  ? "bg-canvas-emphasis text-canvas-emphasis-foreground"
                  : "bg-surface-deep/75 text-ink-muted"
              }`}
              data-ref-rank-badge={badge.rank}
            >
              {badge.label}
            </span>
            {item.thumbnailUrl ? (
              <DeliveryImage src={item.thumbnailUrl} alt="" className="size-3.5 shrink-0 rounded-sm object-cover" />
            ) : null}
            <span className="max-w-24 truncate">@{item.label}</span>
            {canReorder && onReorder ? (
              <span
                className="inline-flex items-center gap-0.5 opacity-0 transition-opacity group-hover/chip:opacity-100 group-focus-within/chip:opacity-100"
                data-ref-order-controls
              >
                {index > 0 ? (
                  <button
                    type="button"
                    aria-label={`将 ${item.label} 设为首图`}
                    title="设为首图"
                    data-ref-move-front={item.id}
                    onClick={(e) => { e.stopPropagation(); onReorder(moveToFront(ids, index)); }}
                    className="grid size-4 place-items-center rounded-full hover:bg-surface-hover hover:text-ink"
                  >
                    <ArrowUpToLine className="size-2.5" aria-hidden="true" />
                  </button>
                ) : null}
                {index > 0 ? (
                  <button
                    type="button"
                    aria-label={`左移 ${item.label}`}
                    title="左移"
                    data-ref-move-left={item.id}
                    onClick={(e) => { e.stopPropagation(); onReorder(moveByDelta(ids, index, -1)); }}
                    className="grid size-4 place-items-center rounded-full hover:bg-surface-hover hover:text-ink"
                  >
                    <ChevronLeft className="size-2.5" aria-hidden="true" />
                  </button>
                ) : null}
                {index < items.length - 1 ? (
                  <button
                    type="button"
                    aria-label={`右移 ${item.label}`}
                    title="右移"
                    data-ref-move-right={item.id}
                    onClick={(e) => { e.stopPropagation(); onReorder(moveByDelta(ids, index, 1)); }}
                    className="grid size-4 place-items-center rounded-full hover:bg-surface-hover hover:text-ink"
                  >
                    <ChevronRight className="size-2.5" aria-hidden="true" />
                  </button>
                ) : null}
              </span>
            ) : null}
            <button
              type="button"
              aria-label={item.removeAriaLabel}
              title="点击移除"
              onClick={(e) => { e.stopPropagation(); onRemove(item.id); }}
              className="grid size-4 place-items-center rounded-full opacity-60 transition hover:bg-surface-hover hover:opacity-100"
            >
              <X className="size-2.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </>
  );
}

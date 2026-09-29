"use client";

import { X } from "lucide-react";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { ComposerReference } from "@/lib/zhiying/studio-agent/types";
import { useAssetDeliveryPreviewUrl } from "./use-asset-delivery-preview";

export type ComposerReferenceCard = ComposerReference & {
  sourceTitle: string;
  sourceKindLabel: string;
  previewUrl?: string;
  /** 缩略图对应的资产 id：previewUrl 是时效签名地址，过期经它续签（缺失时由 URL 反推）。 */
  previewAssetId?: string;
  /** LibTV1.5 素材职责标注（目标视频节点 content.references[].note 注入）。 */
  note?: string;
};

export type ComposerMark = {
  id: string;
  referenceId: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

export function ComposerReferenceCards({
  references,
  marks = [],
  markMode = false,
  projectId,
  onRemove,
  onMarksChange,
}: {
  references: ComposerReferenceCard[];
  marks?: ComposerMark[];
  markMode?: boolean;
  /** 续签 projectId：引用卡缩略图的签名地址过期后经它换发。 */
  projectId?: string;
  onRemove: (edgeId: string) => void;
  onMarksChange?: (marks: ComposerMark[]) => void;
}) {
  if (!references.length) return null;
  return (
    <div className="flex min-h-[52px] items-center gap-2 overflow-x-auto px-2 pt-2" aria-label="引用节点">
      {references.map((reference) => (
        <ReferenceThumb
          key={reference.edgeId ?? reference.referenceId}
          reference={reference}
          marks={marks.filter((mark) => mark.referenceId === reference.referenceId)}
          markMode={markMode}
          projectId={projectId}
          onRemove={onRemove}
          onMarksChange={onMarksChange}
          allMarks={marks}
        />
      ))}
    </div>
  );
}

function ReferenceThumb({
  reference,
  marks,
  allMarks,
  markMode,
  projectId,
  onRemove,
  onMarksChange,
}: {
  reference: ComposerReferenceCard;
  marks: ComposerMark[];
  allMarks: ComposerMark[];
  markMode: boolean;
  projectId?: string;
  onRemove: (edgeId: string) => void;
  onMarksChange?: (marks: ComposerMark[]) => void;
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

  return (
    <div
      className={`group/reference relative size-12 shrink-0 rounded-[12px] border border-line-strong bg-surface-popover p-1 outline-none transition-[border-color,background-color,transform] duration-150 hover:border-ink-floor focus-within:border-ink-muted ${markMode ? "cursor-crosshair ring-1 ring-accent-info/50" : ""}`}
      title={`${reference.ordinal}. ${reference.sourceTitle}${reference.note ? ` · ${reference.note}` : ""}`}
      data-reference-card={reference.referenceId}
    >
      <div
        ref={boxRef}
        className="relative grid size-full place-items-center overflow-hidden rounded-[8px] bg-surface-node text-[10px] text-ink-muted shadow-[inset_0_0_0_1px_rgba(255,255,255,.04)]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt=""
            className="pointer-events-none absolute inset-0 size-full object-cover"
            draggable={false}
            onLoad={delivery.onLoad}
            onError={delivery.onError}
          />
        ) : (
          <span aria-hidden="true">{reference.sourceKindLabel.slice(0, 2)}</span>
        )}
        {marks.map((mark) => (
          <span
            key={mark.id}
            className="absolute border border-accent-info/90 bg-accent-info/20"
            style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%`, width: `${mark.w * 100}%`, height: `${mark.h * 100}%` }}
          >
            {onMarksChange ? (
              <button
                type="button"
                className="absolute -right-1 -top-1 grid size-3 place-items-center rounded-full bg-black/70 text-[8px] text-white"
                aria-label="删除标记"
                onClick={(event) => {
                  event.stopPropagation();
                  onMarksChange(allMarks.filter((item) => item.id !== mark.id));
                }}
              >
                ×
              </button>
            ) : null}
          </span>
        ))}
        {draft ? (
          <span
            className="pointer-events-none absolute border border-dashed border-accent-info/70 bg-accent-info/15"
            style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%` }}
          />
        ) : null}
      </div>
      <span className="pointer-events-none absolute left-1 top-1 grid size-[14px] place-items-center rounded-full bg-black/65 text-[10px] tabular-nums text-white/90">
        {reference.ordinal}
      </span>
      <button
        type="button"
        className="absolute -right-1.5 -top-1.5 grid size-6 scale-75 place-items-center rounded-full border border-line-strong bg-surface-deep text-white/75 opacity-0 transition-[opacity,scale,background-color] duration-150 group-hover/reference:scale-100 group-hover/reference:opacity-100 focus-visible:scale-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96]"
        aria-label={`移除引用 ${reference.ordinal}`}
        onClick={() => reference.edgeId && onRemove(reference.edgeId)}
      >
        <X className="size-3" strokeWidth={1.7} />
      </button>
    </div>
  );
}

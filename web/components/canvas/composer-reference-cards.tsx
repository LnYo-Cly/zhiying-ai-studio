"use client";

import { X } from "lucide-react";
import type { ComposerReference } from "@/lib/zhiying/studio-agent/types";

export type ComposerReferenceCard = ComposerReference & {
  sourceTitle: string;
  sourceKindLabel: string;
  previewUrl?: string;
};

export function ComposerReferenceCards({
  references,
  onRemove,
}: {
  references: ComposerReferenceCard[];
  onRemove: (edgeId: string) => void;
}) {
  if (!references.length) return null;
  return (
    <div className="flex min-h-[52px] items-center gap-2 overflow-x-auto px-2 pt-2" aria-label="引用节点">
      {references.map((reference) => (
        <div
          key={reference.edgeId ?? reference.referenceId}
          className="group/reference relative size-12 shrink-0 rounded-[12px] border border-[#525252] bg-[#202020] p-1 outline-none transition-[border-color,background-color,transform] duration-150 hover:border-[#858585] focus-within:border-[#a8a8a8]"
          title={`${reference.ordinal}. ${reference.sourceTitle}`}
        >
          <div
            className="grid size-full place-items-center rounded-[8px] bg-[#2b2b2b] bg-cover bg-center text-[10px] text-[#b8b8b8] shadow-[inset_0_0_0_1px_rgba(255,255,255,.04)]"
            style={reference.previewUrl ? { backgroundImage: `url(${JSON.stringify(reference.previewUrl)})` } : undefined}
          >
            {!reference.previewUrl ? <span aria-hidden="true">{reference.sourceKindLabel.slice(0, 2)}</span> : null}
          </div>
          <span className="pointer-events-none absolute left-1 top-1 grid size-[14px] place-items-center rounded-full bg-black/65 text-[10px] tabular-nums text-white/90">
            {reference.ordinal}
          </span>
          <button
            type="button"
            className="absolute -right-1 -top-1 grid size-[18px] scale-75 place-items-center rounded-full border border-[#5c5c5c] bg-[#1e1e1e] text-white/75 opacity-0 transition-[opacity,scale,background-color] duration-150 group-hover/reference:scale-100 group-hover/reference:opacity-100 focus-visible:scale-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 active:scale-[0.96]"
            aria-label={`移除引用 ${reference.ordinal}`}
            onClick={() => reference.edgeId && onRemove(reference.edgeId)}
          >
            <X className="size-3" strokeWidth={1.7} />
          </button>
        </div>
      ))}
    </div>
  );
}

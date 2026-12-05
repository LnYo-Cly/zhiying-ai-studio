"use client";

import { useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";

/**
 * 资产条「风格引用」槽：content.styleRefNodeId → 画布 image/scene 节点。
 * 空态虚线 chip → Popover 选；有值缩略+标题；dangling「已失效」可清。
 * 风格不进 sourceAssetIds——一致性走画面 prompt 的「风格参考：{标题}」注入。
 */

export type ReferenceOption = { id: string; label: string; url?: string; prompt?: string };

export function StyleRefSlot({ value, options, onPatch }: {
  value: string | undefined;
  options: ReferenceOption[];
  onPatch: (styleRefNodeId: string | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? options.find((o) => o.id === value) : undefined;

  if (value) {
    return (
      <span className="inline-flex items-center gap-1" data-style-ref={value}>
        {selected?.url ? (
          <DeliveryImage src={selected.url} alt="" className="size-5 shrink-0 rounded object-cover ring-1 ring-line-strong" />
        ) : selected ? (
          <span className="size-5 shrink-0 rounded bg-accent-info/15 text-center text-[11px] leading-5 text-accent-info">风</span>
        ) : (
          <span className="grid h-5 shrink-0 place-items-center rounded border border-dashed border-line bg-surface-deep px-1 text-[11px] text-ink-floor">失效</span>
        )}
        <span className="max-w-28 truncate text-[11px] text-ink-muted">{selected?.label ?? "风格引用已失效"}</span>
        <button type="button" className="grid size-4 shrink-0 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink" onClick={() => onPatch(undefined)} aria-label="清除风格引用">
          <X className="size-3" />
        </button>
      </span>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<button type="button" className="inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong px-2 py-0.5 text-[11px] text-ink-floor transition hover:border-accent-info/50 hover:text-accent-info" aria-label="添加风格引用" />}>
        <ImagePlus className="size-3" />风格引用
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-0">
        <ScrollArea className="max-h-56">
          <div className="p-1.5">
            {options.length === 0 ? <p className="px-2 py-3 text-center text-[11px] text-ink-floor">画布上暂无图片/场景节点</p> : options.map((o) => (
              <button key={o.id} type="button" className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-xs text-ink-soft transition hover:bg-surface-hover" onClick={() => { onPatch(o.id); setOpen(false); }}>
                {o.url ? <DeliveryImage src={o.url} alt="" className="size-7 shrink-0 rounded object-cover" /> : <span className="grid size-7 shrink-0 place-items-center rounded bg-surface-deep text-[11px] text-ink-floor">场景</span>}
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
              </button>
            ))}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}

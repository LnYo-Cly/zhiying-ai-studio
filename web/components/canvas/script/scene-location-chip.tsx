"use client";

import { useState } from "react";
import { MapPin, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { ReferenceOption } from "./style-ref-slot";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";

/**
 * 场块 locationRef chip：场景头旁选画布 image/scene 节点（地点资产）。
 * 有值显示节点标题缩略（Popover 内可切「作为画面参考」写 locationRefAsReference，
 * 生成画面时并入 sourceAssetIds 保持跨镜背景一致）；dangling「已失效」；均可清。
 */
export function SceneLocationChip({ value, options, asReference, onPatch, onPatchReference }: {
  value: string | undefined;
  options: ReferenceOption[];
  /** 地点图片是否作为生成画面参考（G7）。 */
  asReference?: boolean;
  onPatch: (locationRef: string | undefined) => void;
  /** 「作为画面参考」回写（screenplay-tab 接线，写 scene.locationRefAsReference）。 */
  onPatchReference?: (asReference: boolean | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? options.find((o) => o.id === value) : undefined;

  if (value) {
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger render={<button type="button" className="inline-flex shrink-0 items-center gap-0.5 rounded bg-accent-success/10 px-1.5 py-px text-[10px] text-accent-success hover:bg-accent-success/20" data-location-chip={value} />}>
          <MapPin className="size-2.5" />
          <span className="max-w-24 truncate">{selected?.label ?? "已失效"}</span>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-52 p-2">
          {onPatchReference ? (
            <label className="flex items-center justify-between gap-2 rounded-md px-1 py-1 text-[11px] text-ink-soft" data-location-reference>
              <span>作为画面参考<span className="block text-[9px] text-ink-floor">生成时并入参考图，保持同一地点</span></span>
              <input
                type="checkbox"
                checked={Boolean(asReference)}
                onChange={(e) => onPatchReference(e.target.checked || undefined)}
                className="size-3.5 accent-emerald-400"
              />
            </label>
          ) : null}
          <button type="button" className="mt-1 flex w-full items-center justify-between rounded-md px-1 py-1 text-[11px] text-ink-floor hover:bg-surface-hover hover:text-ink" onClick={() => { onPatch(undefined); setOpen(false); }}>
            清除地点引用
            <X className="size-3" />
          </button>
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<button type="button" className="grid size-5 shrink-0 place-items-center rounded-full border border-dashed border-line-strong text-ink-floor hover:border-accent-success/50 hover:text-accent-success" aria-label="添加地点引用" />}>
        <MapPin className="size-2.5" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-52 p-0">
        <ScrollArea className="max-h-56">
          <div className="p-1.5">
            {options.length === 0 ? <p className="px-2 py-3 text-center text-[11px] text-ink-floor">画布上暂无图片/场景节点</p> : options.map((o) => (
              <button key={o.id} type="button" className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-[12px] text-ink-soft transition hover:bg-surface-hover" onClick={() => { onPatch(o.id); setOpen(false); }}>
                {o.url ? <DeliveryImage src={o.url} alt="" className="size-7 shrink-0 rounded object-cover" /> : <span className="grid size-7 shrink-0 place-items-center rounded bg-surface-deep text-[9px] text-ink-floor">场景</span>}
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
              </button>
            ))}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}

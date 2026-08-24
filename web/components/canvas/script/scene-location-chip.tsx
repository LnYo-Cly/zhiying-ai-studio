"use client";

import { useState } from "react";
import { MapPin, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { ReferenceOption } from "./style-ref-slot";

/**
 * 场块 locationRef chip：场景头旁选画布 image/scene 节点（地点资产）。
 * 有值显示节点标题缩略；dangling「已失效」；均可清。
 */
export function SceneLocationChip({ value, options, onPatch }: {
  value: string | undefined;
  options: ReferenceOption[];
  onPatch: (locationRef: string | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? options.find((o) => o.id === value) : undefined;

  if (value) {
    return (
      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-400/10 px-1.5 py-px text-[10px] text-emerald-300" data-location-chip={value}>
        <MapPin className="size-2.5" />
        <span className="max-w-24 truncate">{selected?.label ?? "已失效"}</span>
        <button type="button" className="rounded px-0.5 text-emerald-200/70 hover:bg-emerald-400/20 hover:text-emerald-100" onClick={() => onPatch(undefined)} aria-label="清除地点引用">
          <X className="size-2.5" />
        </button>
      </span>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<button type="button" className="grid size-5 shrink-0 place-items-center rounded-full border border-dashed border-line-strong text-ink-floor hover:border-emerald-400/50 hover:text-emerald-300" aria-label="添加地点引用" />}>
        <MapPin className="size-2.5" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-52 p-0">
        <ScrollArea className="max-h-56">
          <div className="p-1.5">
            {options.length === 0 ? <p className="px-2 py-3 text-center text-[11px] text-ink-floor">画布上暂无图片/场景节点</p> : options.map((o) => (
              <button key={o.id} type="button" className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-[12px] text-ink-soft transition hover:bg-surface-hover" onClick={() => { onPatch(o.id); setOpen(false); }}>
                {o.url ? <img src={o.url} alt="" className="size-7 shrink-0 rounded object-cover" /> : <span className="grid size-7 shrink-0 place-items-center rounded bg-surface-deep text-[9px] text-ink-floor">场景</span>}
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
              </button>
            ))}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}

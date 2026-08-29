"use client";

import { Check } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";

/** 画幅选项（G1：content.aspectRatio，生成链路全继承）。从 script-panel 拆出控规模。 */
const ASPECT_RATIOS: ScriptNodeContentV2["aspectRatio"][] = ["16:9", "9:16", "1:1", "4:3", "3:4"];

export function AspectRatioPicker({ value, onPick }: {
  value: NonNullable<ScriptNodeContentV2["aspectRatio"]>;
  onPick: (ratio: ScriptNodeContentV2["aspectRatio"]) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger render={<button type="button" className="shrink-0 rounded-full border border-line-strong bg-surface-hover/50 px-2 py-0.5 text-[11px] font-bold text-ink-soft hover:bg-surface-hover" aria-label="画幅比例" data-aspect-ratio={value} />}>
        {value}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-28 p-1.5">
        {ASPECT_RATIOS.map((ratio) => (
          <button key={ratio} type="button" className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[12px] transition hover:bg-surface-hover ${value === ratio ? "font-bold text-ink" : "text-ink-soft"}`} onClick={() => onPick(ratio)}>
            {ratio}
            {value === ratio ? <Check className="size-3" /> : null}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

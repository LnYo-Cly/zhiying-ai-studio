"use client";

import { useState } from "react";
import { Film, Frame, RectangleHorizontal, RectangleVertical, Square } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** 媒体条共用按钮样式（从 media-node-toolbar 随扩图菜单迁出，两处共用）。 */
export const itemClass = "flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-ink transition hover:bg-surface-hover";
export const menuItemClass = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] text-ink transition hover:bg-surface-hover";

const OUTPAINT_MODES = [
  { mode: "expand-4", label: "四向扩展", icon: Frame },
  { mode: "16:9", label: "横屏 16:9", icon: RectangleHorizontal },
  { mode: "9:16", label: "竖屏 9:16", icon: RectangleVertical },
  { mode: "1:1", label: "方形 1:1", icon: Square },
  { mode: "21:9", label: "宽幅 21:9", icon: Film },
] as const;

/** 扩图菜单：Popover 选目标布局，点击即回调并关闭。 */
export function OutpaintMenu({ onMode }: { onMode: (mode: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={itemClass}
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
            className={menuItemClass}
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

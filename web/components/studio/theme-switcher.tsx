"use client";

import { Palette } from "lucide-react";

import { ThemeModeGroup, ThemeSkinGroup } from "@/components/theme/theme-groups";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTheme } from "@/lib/theme/theme-store";

/** 门户顶栏紧凑外观入口：一键切换明暗模式与三套皮肤主题包。 */
export function ThemeSwitcher({ className = "" }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  return (
    <Popover>
      <PopoverTrigger render={<button type="button" aria-label="外观与主题" aria-haspopup="dialog" className={`grid size-11 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong md:size-8 ${className}`}><Palette className="size-4" aria-hidden="true" /></button>} />
      <PopoverContent side="bottom" align="end" className="w-[276px] rounded-[12px] p-2.5 text-ink-soft" data-theme-panel>
        <ThemeModeGroup mode={theme.mode} onChange={(mode) => setTheme({ mode })} />
        <ThemeSkinGroup skin={theme.skin} onChange={(skin) => setTheme({ skin })} />
      </PopoverContent>
    </Popover>
  );
}

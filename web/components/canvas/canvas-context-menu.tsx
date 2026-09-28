"use client";

import { useMemo } from "react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem as ContextMenuPrimitiveItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
} from "@/components/ui/context-menu";

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  hint?: string;
  destructive?: boolean;
  separator?: boolean;
  disabled?: boolean;
}

export interface CanvasContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onSelect: (id: string) => void;
  onClose: () => void;
}

/** 画布右键菜单：虚拟锚点落在右键坐标（x/y 为视口坐标），
 *  外点关闭/Esc/方向键导航交给 base-ui ContextMenu（手写监听已退役）。
 *  条目结构由 canvas-context-menu-items.ts 提供。 */
export function CanvasContextMenu({ x, y, items, onSelect, onClose }: CanvasContextMenuProps) {
  const anchor = useMemo(
    () => ({
      getBoundingClientRect: () => ({
        x, y, top: y, left: x, right: x, bottom: y, width: 0, height: 0,
      }),
    }),
    [x, y],
  );

  return (
    <ContextMenu open onOpenChange={(open) => { if (!open) onClose(); }}>
      <ContextMenuContent
        anchor={anchor}
        side="right"
        align="start"
        sideOffset={0}
        alignOffset={0}
        data-canvas-context-menu
        className="z-[700] w-auto min-w-[160px] rounded-lg border border-line-soft bg-surface-popover p-1 shadow-pop ring-0 backdrop-blur-xl"
      >
        {items.map((item) =>
          item.separator ? (
            <ContextMenuSeparator key={item.id} className="mx-0 my-1 bg-surface-hover" />
          ) : (
            <ContextMenuPrimitiveItem
              key={item.id}
              disabled={item.disabled}
              variant={item.destructive ? "destructive" : "default"}
              className={cn(
                "gap-2 rounded-md px-2.5 py-1.5 text-xs transition data-disabled:opacity-40",
                item.destructive
                  ? "data-[variant=destructive]:text-accent-danger data-[variant=destructive]:focus:bg-accent-danger/15 data-[variant=destructive]:focus:text-accent-danger data-[variant=destructive]:focus:**:text-accent-danger"
                  : "text-ink-soft focus:bg-surface-hover focus:text-ink-soft focus:**:text-ink-soft",
              )}
              onClick={() => onSelect(item.id)}
            >
              {item.icon ? <item.icon className="size-3.5 shrink-0" /> : <span className="w-4" />}
              <span className="flex-1 truncate font-medium">{item.label}</span>
              {item.hint ? (
                <ContextMenuShortcut className="text-[10px] tracking-normal text-ink-floor group-focus/context-menu-item:text-ink-muted">
                  {item.hint}
                </ContextMenuShortcut>
              ) : null}
            </ContextMenuPrimitiveItem>
          ),
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}

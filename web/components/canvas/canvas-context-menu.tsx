"use client";

import { useEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";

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

/** Lightweight right-click context menu. Closes on outside click or Esc. */
export function CanvasContextMenu({ x, y, items, onSelect, onClose }: CanvasContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  // Clamp position so the menu doesn't overflow the viewport.
  const maxX = typeof window !== "undefined" ? window.innerWidth - 200 : x;
  const maxY = typeof window !== "undefined" ? window.innerHeight - items.length * 32 - 16 : y;
  const left = Math.min(x, maxX);
  const top = Math.min(y, maxY);

  return (
    <div
      ref={ref}
      className="fixed z-50 min-w-[160px] rounded-lg border border-line-soft bg-[#1d1f22] p-1 shadow-[0_8px_24px_rgba(0,0,0,0.4)] backdrop-blur-xl"
      style={{ left, top }}
    >
      {items.map((item) =>
        item.separator ? (
          <div key={item.id} className="my-1 h-px bg-surface-hover" />
        ) : (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition ${
              item.destructive
                ? "text-[#f87171] hover:bg-[#3d1d1d]"
                : "text-ink-soft hover:bg-surface-hover disabled:opacity-40 disabled:hover:bg-transparent"
            }`}
            onClick={() => { onSelect(item.id); onClose(); }}
          >
            {item.icon ? <item.icon className="size-3.5 shrink-0" /> : <span className="w-4" />}
            <span className="flex-1 truncate font-medium">{item.label}</span>
            {item.hint ? <span className="text-[10px] text-ink-floor">{item.hint}</span> : null}
          </button>
        ),
      )}
    </div>
  );
}

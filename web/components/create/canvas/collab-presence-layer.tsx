"use client";

import { useMemo } from "react";
import { collapseTabs, type RemotePresence } from "@/lib/zhiying/collab/presence-store";

/**
 * 远端 presence 渲染层（P1-4）：光标（名字标签 + 稳定色）与选区高亮。
 * 独立于 CanvasStage 的 memo 边界（presence 100ms 级更新不该触发画布重渲）；
 * screen = canvas * zoom + pan（与 stage 的 translate3d+scale 同一坐标系）。
 */
export function CollabPresenceLayer({ presences, canvasZoom, canvasPan }: {
  presences: Map<string, RemotePresence>;
  canvasZoom: number;
  canvasPan: { x: number; y: number };
}) {
  const visible = useMemo(() => collapseTabs(presences).filter((presence) => presence.cursor), [presences]);
  if (!visible.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-[70] overflow-hidden" aria-hidden="true" data-collab-presence>
      {visible.map((presence) => {
        const left = presence.cursor!.x * canvasZoom + canvasPan.x;
        const top = presence.cursor!.y * canvasZoom + canvasPan.y;
        return (
          <div
            key={presence.tabId}
            className="absolute flex items-center gap-1 transition-[left,top] duration-100 ease-linear will-change-[left,top]"
            style={{ left, top }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill={presence.color} aria-hidden="true">
              <path d="M4 2l16 7.5-7 2-2.5 7z" stroke="#0f1011" strokeWidth="1.2" />
            </svg>
            <span
              className="max-w-32 truncate rounded-md px-1.5 py-0.5 text-[10px] font-bold text-[#0f1011]"
              style={{ backgroundColor: presence.color }}
            >
              {presence.name}
            </span>
          </div>
        );
      })}
    </div>
  );
}

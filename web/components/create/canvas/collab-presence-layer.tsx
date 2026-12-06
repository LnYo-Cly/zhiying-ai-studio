"use client";

import { LocateFixed } from "lucide-react";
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
              className="max-w-32 truncate rounded-md px-1.5 py-0.5 text-[11px] font-bold text-[#0f1011]"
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

/** 顶栏 presence 头像列（P2）：点头像 = follow 跟随其视口（再点取消）。 */
export function CollabPresenceAvatars({ presences, followActorId, onFollow, onBringEveryone }: {
  presences: Map<string, RemotePresence>;
  followActorId: string | null;
  onFollow: (actorId: string | null) => void;
  /** bring-everyone-to-me：请求全员跟随我的视口（Miro 评审形态）。 */
  onBringEveryone?: () => void;
}) {
  const visible = useMemo(() => collapseTabs(presences), [presences]);
  if (!visible.length) return null;
  return (
    <div className="hidden items-center gap-0.5 md:flex" data-collab-avatars>
      {visible.map((presence) => (
        <button
          key={presence.tabId}
          type="button"
          onClick={() => onFollow(followActorId === presence.actorId ? null : presence.actorId)}
          title={followActorId === presence.actorId ? `取消跟随 ${presence.name}` : `跟随 ${presence.name} 的视口`}
          aria-label={followActorId === presence.actorId ? `取消跟随 ${presence.name}` : `跟随 ${presence.name}`}
          className={`grid size-7 place-items-center rounded-full border text-[11px] font-black text-[#0f1011] transition-transform hover:scale-110 ${followActorId === presence.actorId ? "border-ink-bright ring-2 ring-ink/40" : "border-transparent"}`}
          style={{ backgroundColor: presence.color }}
        >
          {presence.name.slice(0, 1).toUpperCase()}
        </button>
      ))}
      {onBringEveryone && visible.length > 0 ? (
        <button
          type="button"
          onClick={onBringEveryone}
          title="把大家带到我这里（全员跟随你的视口，各自移动即退出）"
          aria-label="把大家带到我这里"
          data-collab-bring
          className="grid size-7 place-items-center rounded-full border border-dashed border-ink-floor/50 text-ink-muted transition hover:border-ink-bright hover:text-ink"
        >
          <LocateFixed className="size-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

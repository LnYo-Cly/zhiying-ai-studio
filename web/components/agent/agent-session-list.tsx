"use client";

// F1 历史 tab 的会话列表：当前会话选中态 + 归档/恢复行内动作。
// 原头部 dropdown 内容收敛到这里（同一能力单实现）。

import { Archive, ArchiveRestore, Check } from "lucide-react";
import type { AgentSessionItem } from "./agent-panel-types";

export function AgentSessionList({ sessions, selectedSessionId, onSelectSession, onArchiveSession, onRestoreSession }: {
  sessions: AgentSessionItem[];
  selectedSessionId?: string | null;
  onSelectSession?: (sessionId: string) => void;
  onArchiveSession?: (sessionId: string) => void;
  onRestoreSession?: (sessionId: string) => void;
}) {
  if (!sessions.length) {
    return <p className="px-4 py-8 text-center text-xs text-ink-muted">还没有历史对话。</p>;
  }
  return (
    <ul className="flex flex-col gap-0.5 p-2" aria-label="历史对话">
      {sessions.map((session) => {
        const archived = session.status === "archived";
        const selected = session.id === selectedSessionId;
        return (
          <li key={session.id} className={`flex w-full items-stretch gap-0.5 rounded-md ${selected ? "bg-surface-hover ring-1 ring-line-soft" : ""}`}>
            <button
              type="button"
              aria-current={selected ? "true" : undefined}
              className={`min-h-11 min-w-0 flex-1 flex-col items-start gap-0.5 rounded-md px-2.5 py-2 text-left transition hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong sm:min-h-0 ${archived ? "opacity-60" : ""}`}
              onClick={() => onSelectSession?.(session.id)}
            >
              <span className={`flex items-center gap-1.5 truncate text-xs font-bold ${selected ? "text-ink" : "text-ink-soft"}`}>
                {selected ? <Check className="size-3 shrink-0" /> : null}
                <span className="truncate">{session.title || "未命名对话"}</span>
                {archived ? <span className="shrink-0 rounded bg-surface-hover px-1 py-px text-[9px] font-bold text-ink-muted">已归档</span> : null}
              </span>
              <span className="text-[10px] text-ink-muted">{new Date(session.updatedAt).toLocaleString("zh-CN")}</span>
            </button>
            {archived ? (
              onRestoreSession ? (
                <button
                  type="button"
                  className="grid size-9 shrink-0 place-items-center self-center rounded-md text-ink-muted transition hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
                  aria-label={`恢复「${session.title || "对话"}」`}
                  title="恢复对话"
                  onClick={() => onRestoreSession(session.id)}
                >
                  <ArchiveRestore className="size-3.5" />
                </button>
              ) : null
            ) : onArchiveSession ? (
              <button
                type="button"
                className="grid size-9 shrink-0 place-items-center self-center rounded-md text-ink-muted transition hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
                aria-label={`归档「${session.title || "对话"}」`}
                title="归档"
                onClick={() => onArchiveSession(session.id)}
              >
                <Archive className="size-3.5" />
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

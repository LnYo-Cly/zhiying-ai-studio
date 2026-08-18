"use client";

// Agent 面板头（对齐 LibTV §11.22 实测）：左标题；右一排 28px 图标钮——
// 历史对话（dropdown 列表）| 新建对话 | 撤销 | 关闭。

import { useEffect, useState, type KeyboardEvent } from "react";
import { Archive, Check, History, RotateCcw, Sparkles, SquarePen, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { AgentSessionItem } from "./agent-panel-types";

export function AgentPanelHeader({
  title,
  onRenameSession,
  onNewSession,
  onUndo,
  canUndo,
  sessions,
  selectedSessionId,
  onSelectSession,
  onArchiveSession,
  onClose,
}: {
  title?: string | null;
  onRenameSession?: (title: string) => void;
  onNewSession?: () => void;
  onUndo: () => void;
  canUndo: boolean;
  sessions?: AgentSessionItem[];
  selectedSessionId?: string | null;
  onSelectSession?: (sessionId: string) => void;
  onArchiveSession?: (sessionId: string) => void;
  onClose?: () => void;
}) {
  const iconBtn = "grid size-11 place-items-center rounded-md text-[#858a93] transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-40 sm:size-7";
  const heading = (title && title.trim()) || "新对话";
  const activeSessions = (sessions ?? []).filter((session) => !session.status || session.status === "active");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(heading);

  useEffect(() => {
    if (!editing) setDraft(heading);
  }, [heading, editing]);

  function commitRename() {
    const next = draft.trim();
    setEditing(false);
    if (!onRenameSession || !next || next === heading) return;
    onRenameSession(next);
  }

  function onTitleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") { event.preventDefault(); commitRename(); }
    if (event.key === "Escape") { event.preventDefault(); setEditing(false); setDraft(heading); }
  }

  return (
    <div className="flex min-h-[52px] shrink-0 items-center justify-between border-b border-line-soft bg-surface-input px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-[#e9e9ea] text-[#18191b]"><Sparkles className="size-3.5" /></span>
        {editing && onRenameSession ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={onTitleKeyDown}
            aria-label="会话标题"
            className="min-w-0 flex-1 truncate rounded-md border border-white/10 bg-transparent px-1.5 py-0.5 text-xs font-black text-[#f1f1f2] outline-none focus-visible:ring-1 focus-visible:ring-white/40"
          />
        ) : (
          <button
            type="button"
            className="min-w-0 truncate text-left text-xs font-black text-[#f1f1f2] transition hover:text-white disabled:cursor-default"
            title={onRenameSession ? `${heading}（点击改名）` : heading}
            disabled={!onRenameSession}
            onClick={() => { if (onRenameSession) setEditing(true); }}
          >
            {heading}
          </button>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {activeSessions.length > 0 && onSelectSession ? (
          <DropdownMenu>
            <DropdownMenuTrigger render={<button type="button" className={iconBtn} aria-label="历史对话" title="历史对话" />}>
              <History className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-y-auto p-1">
              {activeSessions.map((session) => (
                <div
                  key={session.id}
                  className={`flex w-full items-stretch gap-0.5 rounded-md ${session.id === selectedSessionId ? "bg-[#292c31]" : ""}`}
                >
                  <button
                    type="button"
                    aria-current={session.id === selectedSessionId ? "true" : undefined}
                    className="flex min-h-11 min-w-0 flex-1 flex-col gap-0.5 px-2.5 py-2 text-left transition-colors hover:bg-[#292c31] sm:min-h-0"
                    onClick={() => onSelectSession(session.id)}
                  >
                    <span className="flex items-center gap-1.5 truncate text-xs font-bold text-[#d9dadd]">
                      {session.id === selectedSessionId ? <Check className="size-3 shrink-0" /> : null}
                      <span className="truncate">{session.title || "未命名对话"}</span>
                    </span>
                    <span className="text-[10px] text-[#9298a1]">{new Date(session.updatedAt).toLocaleString("zh-CN")}</span>
                  </button>
                  {onArchiveSession ? (
                    <button
                      type="button"
                      className="grid size-9 shrink-0 place-items-center self-center rounded-md text-[#858a93] transition hover:bg-white/10 hover:text-white"
                      aria-label={`归档「${session.title || "对话"}」`}
                      title="归档"
                      onClick={(event) => {
                        event.stopPropagation();
                        onArchiveSession(session.id);
                      }}
                    >
                      <Archive className="size-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        {onNewSession ? (
          <Button type="button" variant="ghost" size="icon-sm" className="size-11 text-[#858a93] hover:text-white sm:size-7" onClick={onNewSession} aria-label="新建对话" title="新建对话"><SquarePen /></Button>
        ) : null}
        <Button type="button" variant="ghost" size="icon-sm" className="size-11 text-[#858a93] hover:text-white disabled:opacity-40 sm:size-7" onClick={onUndo} disabled={!canUndo} aria-label="撤销" title="撤销"><RotateCcw /></Button>
        {onClose ? <Button type="button" variant="ghost" size="icon-sm" className="size-11 text-[#858a93] hover:text-white sm:size-7" onClick={onClose} aria-label="关闭 Agent 面板" title="关闭 Agent 面板"><X /></Button> : null}
      </div>
    </div>
  );
}

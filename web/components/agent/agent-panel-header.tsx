"use client";

// Agent 面板头（对齐 LibTV §11.22 实测）：左标题；右一排 28px 图标钮——
// 历史对话（dropdown 列表）| 新建对话 | 撤销 | 关闭。

import { useEffect, useState, type KeyboardEvent } from "react";
import { Archive, ArchiveRestore, Check, History, RotateCcw, Sparkles, SquarePen, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { AgentSessionItem } from "./agent-panel-types";
import { TitleTip } from "@/components/ui/title-tip";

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
  onRestoreSession,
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
  onRestoreSession?: (sessionId: string) => void;
  onClose?: () => void;
}) {
  const heading = (title && title.trim()) || "新对话";
  const listSessions = sessions ?? [];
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
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground"><Sparkles className="size-3.5" /></span>
        {editing && onRenameSession ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={onTitleKeyDown}
            aria-label="会话标题"
            className="min-w-0 flex-1 truncate rounded-md border border-white/10 bg-transparent px-1.5 py-0.5 text-xs font-black text-ink outline-none focus-visible:ring-1 focus-visible:ring-line-strong"
          />
        ) : (
          <button
            type="button"
            className="min-w-0 truncate text-left text-xs font-black text-ink transition hover:text-ink disabled:cursor-default"
            title={onRenameSession ? `${heading}（点击改名）` : heading}
            disabled={!onRenameSession}
            onClick={() => { if (onRenameSession) setEditing(true); }}
          >
            {heading}
          </button>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {listSessions.length > 0 && onSelectSession ? (
          <DropdownMenu>
            <TitleTip label="历史对话">
              <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon-sm" className="size-11 text-ink-muted hover:text-ink sm:size-7" aria-label="历史对话" />}>
                <History className="size-4" />
              </DropdownMenuTrigger>
            </TitleTip>
            <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-y-auto p-1">
              {listSessions.map((session) => {
                return (
                <div
                  key={session.id}
                  className={`flex w-full items-stretch gap-0.5 rounded-md ${session.id === selectedSessionId ? "bg-surface-card" : ""}`}
                >
                  {/* DropdownMenuItem：纳入 base-ui 菜单键盘遍历（此前裸 button 键盘用户无法切换会话） */}
                  <DropdownMenuItem
                    aria-current={session.id === selectedSessionId ? "true" : undefined}
                    className={`min-h-11 min-w-0 flex-1 flex-col items-start gap-0.5 px-2.5 py-2 sm:min-h-0 ${session.status === "archived" ? "opacity-60" : ""}`}
                    onClick={() => onSelectSession(session.id)}
                  >
                    <span className="flex items-center gap-1.5 truncate text-xs font-bold text-ink-soft">
                      {session.id === selectedSessionId ? <Check className="size-3 shrink-0" /> : null}
                      <span className="truncate">{session.title || "未命名对话"}</span>
                      {session.status === "archived" ? <span className="shrink-0 rounded bg-surface-hover px-1 py-px text-[9px] font-bold text-ink-muted">已归档</span> : null}
                    </span>
                    <span className="text-[10px] text-ink-muted">{new Date(session.updatedAt).toLocaleString("zh-CN")}</span>
                  </DropdownMenuItem>
                  {session.status === "archived" ? (
                    onRestoreSession ? (
                      <button
                        type="button"
                        className="grid size-9 shrink-0 place-items-center self-center rounded-md text-ink-muted transition hover:bg-surface-hover hover:text-ink"
                        aria-label={`恢复「${session.title || "对话"}」`}
                        title="恢复对话"
                        onClick={(event) => {
                          event.stopPropagation();
                          onRestoreSession(session.id);
                        }}
                      >
                        <ArchiveRestore className="size-3.5" />
                      </button>
                    ) : null
                  ) : onArchiveSession ? (
                    <button
                      type="button"
                      className="grid size-9 shrink-0 place-items-center self-center rounded-md text-ink-muted transition hover:bg-surface-hover hover:text-ink"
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
              );})}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        {onNewSession ? (
          <Button type="button" variant="ghost" size="icon-sm" className="size-11 text-ink-muted hover:text-ink sm:size-7" onClick={onNewSession} aria-label="新建对话"><SquarePen /></Button>
        ) : null}
        <TitleTip label="撤销"><Button type="button" variant="ghost" size="icon-sm" className="size-11 text-ink-muted hover:text-ink disabled:opacity-40 sm:size-7" onClick={onUndo} disabled={!canUndo} aria-label="撤销"><RotateCcw /></Button></TitleTip>
        {onClose ? <TitleTip label="关闭 Agent 面板"><Button type="button" variant="ghost" size="icon-sm" className="size-11 text-ink-muted hover:text-ink sm:size-7" onClick={onClose} aria-label="关闭 Agent 面板"><X /></Button></TitleTip> : null}
      </div>
    </div>
  );
}

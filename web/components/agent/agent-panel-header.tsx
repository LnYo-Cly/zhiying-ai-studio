"use client";

// Agent 面板头（F1）：左侧标题 + 连接状态点；右侧 28px 图标钮——
// 新建对话 | 撤销 | 关闭。历史会话由面板 tab 承载，头部不再开 dropdown。

import { useEffect, useState, type KeyboardEvent } from "react";
import { RotateCcw, Sparkles, SquarePen, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TitleTip } from "@/components/ui/title-tip";

export type AgentPanelStatus =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "streaming" }
  | { kind: "reconnecting"; attempt: number }
  | { kind: "waiting" };

const STATUS_PRESENTATION: Record<AgentPanelStatus["kind"], { label: string; dot: string }> = {
  idle: { label: "就绪", dot: "bg-accent-success" },
  busy: { label: "处理中", dot: "bg-accent-info animate-pulse" },
  streaming: { label: "生成中", dot: "bg-accent-info animate-pulse" },
  reconnecting: { label: "重连中", dot: "bg-accent-warning animate-pulse" },
  waiting: { label: "等待回答", dot: "bg-accent-warning" },
};

export function AgentPanelHeader({
  title,
  status,
  onRenameSession,
  onNewSession,
  onUndo,
  canUndo,
  onClose,
}: {
  title?: string | null;
  status?: AgentPanelStatus;
  onRenameSession?: (title: string) => void;
  onNewSession?: () => void;
  onUndo: () => void;
  canUndo: boolean;
  onClose?: () => void;
}) {
  const heading = (title && title.trim()) || "新对话";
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

  const presentation = status ? STATUS_PRESENTATION[status.kind] : null;
  const statusLabel = status?.kind === "reconnecting" && status.attempt > 1 ? `重连中（第 ${status.attempt} 次）` : presentation?.label;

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
            className="min-w-0 flex-1 truncate rounded-md border border-line bg-transparent px-1.5 py-0.5 text-xs font-black text-ink outline-none focus-visible:ring-1 focus-visible:ring-line-strong"
          />
        ) : (
          <button
            type="button"
            className="-mx-1 min-w-0 truncate rounded px-1 text-left text-xs font-black text-ink transition hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong disabled:cursor-default disabled:hover:bg-transparent"
            title={onRenameSession ? `${heading}（点击改名）` : heading}
            disabled={!onRenameSession}
            onClick={() => { if (onRenameSession) setEditing(true); }}
          >
            {heading}
          </button>
        )}
        {presentation ? (
          <span className="flex shrink-0 items-center gap-1.5" role="status" aria-label={`Agent 状态：${statusLabel}`}>
            <span className={`size-1.5 rounded-full ${presentation.dot}`} />
            <span className="text-[10px] text-ink-muted">{statusLabel}</span>
          </span>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {onNewSession ? (
          <Button type="button" variant="ghost" size="icon-sm" className="size-11 text-ink-muted hover:text-ink sm:size-7" onClick={onNewSession} aria-label="新建对话"><SquarePen /></Button>
        ) : null}
        <TitleTip label="撤销"><Button type="button" variant="ghost" size="icon-sm" className="size-11 text-ink-muted hover:text-ink disabled:opacity-40 sm:size-7" onClick={onUndo} disabled={!canUndo} aria-label="撤销"><RotateCcw /></Button></TitleTip>
        {onClose ? <TitleTip label="收起 Agent 面板"><Button type="button" variant="ghost" size="icon-sm" className="size-11 text-ink-muted hover:text-ink sm:size-7" onClick={onClose} aria-label="收起 Agent 面板"><X /></Button></TitleTip> : null}
      </div>
    </div>
  );
}

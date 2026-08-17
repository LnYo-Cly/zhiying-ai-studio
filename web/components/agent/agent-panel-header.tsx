"use client";

// Agent 面板头（对齐 LibTV §11.22 实测）：左标题；右一排 28px 图标钮——
// 历史对话（dropdown 列表）| 新建对话 | 撤销 | 关闭。
// 模型选择器与 Context 用量环都在 composer 底栏（组件库设计位置）。

import { Check, History, RotateCcw, Sparkles, SquarePen, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { AgentSessionItem } from "./agent-panel-types";

export function AgentPanelHeader({
  title,
  onNewSession,
  onUndo,
  canUndo,
  sessions,
  selectedSessionId,
  onSelectSession,
  onClose,
}: {
  title?: string | null;
  onNewSession?: () => void;
  onUndo: () => void;
  canUndo: boolean;
  sessions?: AgentSessionItem[];
  selectedSessionId?: string | null;
  onSelectSession?: (sessionId: string) => void;
  onClose?: () => void;
}) {
  const iconBtn = "grid size-11 place-items-center rounded-md text-[#858a93] transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-40 sm:size-7";
  const heading = (title && title.trim()) || "新对话";
  return (
    <div className="flex min-h-[52px] shrink-0 items-center justify-between border-b border-line-soft bg-surface-input px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-[#e9e9ea] text-[#18191b]"><Sparkles className="size-3.5" /></span>
        <span className="truncate text-xs font-black text-[#f1f1f2]" title={heading}>{heading}</span>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {(sessions?.length ?? 0) > 0 && onSelectSession ? (
          <DropdownMenu>
            <DropdownMenuTrigger render={<button type="button" className={iconBtn} aria-label="历史对话" title="历史对话" />}>
              <History className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-y-auto p-1">
              {sessions!.map((session) => (
                <button
                  key={session.id}
                  type="button"
                  aria-current={session.id === selectedSessionId ? "true" : undefined}
                  className={`flex w-full min-h-11 flex-col gap-0.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-[#292c31] sm:min-h-0 ${session.id === selectedSessionId ? "bg-[#292c31]" : ""}`}
                  onClick={() => onSelectSession(session.id)}
                >
                  <span className="flex items-center gap-1.5 truncate text-xs font-bold text-[#d9dadd]">
                    {session.id === selectedSessionId ? <Check className="size-3 shrink-0" /> : null}
                    <span className="truncate">{session.title || "未命名对话"}</span>
                  </span>
                  <span className="text-[10px] text-[#9298a1]">{new Date(session.updatedAt).toLocaleString("zh-CN")}</span>
                </button>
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

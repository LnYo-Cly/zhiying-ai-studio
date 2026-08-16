"use client";

// Agent 面板头（对齐 LibTV §11.22 实测）：左标题；右一排 28px 图标钮——
// Context 用量环（增强项）| 历史对话（dropdown 列表，替代整行 Tabs）| 清空 | 撤销 | 关闭。
// 模型选择器不在头部（LibTV 放 composer 底栏，已移过去）。

import { Check, History, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { Context, ContextContent, ContextContentBody, ContextContentFooter, ContextContentHeader, ContextTrigger } from "@/components/ai-elements/context";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { AgentSessionItem } from "./agent-panel-types";

export function AgentPanelHeader({ models, currentModel, onClear, onUndo, canUndo, usedTokens, sessions, selectedSessionId, onSelectSession, onClose }: {
  models: ModelCatalogItem[];
  currentModel?: string;
  onClear: () => void;
  onUndo: () => void;
  canUndo: boolean;
  usedTokens?: number | null;
  sessions?: AgentSessionItem[];
  selectedSessionId?: string | null;
  onSelectSession?: (sessionId: string) => void;
  onClose?: () => void;
}) {
  const current = models.find((model) => model.id === currentModel);
  const maxTokens = current?.contextWindowTokens ?? null;
  const showContext = usedTokens != null && maxTokens != null && maxTokens > 0;
  const iconBtn = "grid size-7 place-items-center rounded-md text-[#858a93] transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-40";
  return (
    <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-[#2a2c30] bg-[#212121] px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-[#e9e9ea] text-[#18191b]"><Sparkles className="size-3.5" /></span>
        <span className="truncate text-xs font-black text-[#f1f1f2]">新对话</span>
        {showContext ? (
          <Context usedTokens={usedTokens!} maxTokens={maxTokens!} modelId={currentModel}>
            <ContextTrigger size="icon-sm" variant="ghost" className="ml-1 size-6" aria-label="上下文用量" title="上下文用量" />
            <ContextContent>
              <ContextContentHeader />
              <ContextContentBody />
              <ContextContentFooter />
            </ContextContent>
          </Context>
        ) : null}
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
                  className={`flex w-full flex-col gap-0.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-[#292c31] ${session.id === selectedSessionId ? "bg-[#292c31]" : ""}`}
                  onClick={() => onSelectSession(session.id)}
                >
                  <span className="flex items-center gap-1.5 truncate text-xs font-bold text-[#d9dadd]">
                    {session.id === selectedSessionId ? <Check className="size-3 shrink-0" /> : null}
                    <span className="truncate">{session.title}</span>
                  </span>
                  <span className="text-[10px] text-[#6b7079]">{new Date(session.updatedAt).toLocaleString("zh-CN")}</span>
                </button>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        <Button type="button" variant="ghost" size="icon-sm" className="size-7 text-[#858a93] hover:text-white" onClick={onClear} aria-label="清空对话" title="清空对话"><Trash2 /></Button>
        <Button type="button" variant="ghost" size="icon-sm" className="size-7 text-[#858a93] hover:text-white disabled:opacity-40" onClick={onUndo} disabled={!canUndo} aria-label="撤销" title="撤销"><RotateCcw /></Button>
        {onClose ? <Button type="button" variant="ghost" size="icon-sm" className="size-7 text-[#858a93] hover:text-white" onClick={onClose} aria-label="关闭 Agent 面板" title="关闭 Agent 面板"><X /></Button> : null}
      </div>
    </div>
  );
}

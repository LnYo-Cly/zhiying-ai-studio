"use client";

import { Check, ChevronDown, Plus, RefreshCw, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { type DragEvent, type RefObject } from "react";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Message, MessageContent } from "@/components/ui/message";
import { MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem, MessageScrollerProvider, MessageScrollerViewport } from "@/components/ui/message-scroller";
import { ComposerChip, ComposerControls, ComposerIconButton, ComposerInputArea, ComposerSendButton, ComposerSurface } from "@/components/canvas/composer-shell";
import { agentSuggestions, capabilityCards, renderRichText, toolPresets, type AgentMentionItem, type AgentSessionItem } from "./agent-panel-types";

export function AgentPanelHeader({ models, currentModel, onSwitchModel, onClear, onUndo, canUndo }: {
  models: ModelCatalogItem[]; currentModel?: string; onSwitchModel?: (modelId: string) => void; onClear: () => void; onUndo: () => void; canUndo: boolean;
}) {
  return <div className="flex h-12 shrink-0 items-center justify-between border-b border-[#2a2c30] px-4 lg:pr-12"><div className="flex items-center gap-2"><span className="grid size-7 place-items-center rounded-md bg-[#e9e9ea] text-[#18191b]"><Sparkles className="size-3.5" /></span><span className="text-xs font-black text-[#f1f1f2]">新对话</span></div><div className="flex items-center gap-2">{models.length > 0 && onSwitchModel ? <DropdownMenu><DropdownMenuTrigger render={<button type="button" className="flex items-center gap-1.5 rounded-md border border-[#303237] bg-[#202225] px-2.5 py-1.5 text-[10px] font-bold text-[#9ca0a8] transition-colors hover:bg-[#25272b] hover:text-white" />}><span className="max-w-[120px] truncate">{models.find((model) => model.id === currentModel)?.displayName || currentModel || "选择模型"}</span><ChevronDown className="size-3" /></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-48">{models.map((model) => <DropdownMenuItem key={model.id} onClick={() => onSwitchModel(model.id)} className="text-xs"><span className="truncate">{model.displayName}</span>{model.id === currentModel ? <Check className="ml-auto" /> : null}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu> : null}<div className="flex items-center gap-1"><Button type="button" variant="ghost" size="icon-sm" className="text-[#858a93] hover:text-white" onClick={onClear} aria-label="清空对话" title="清空对话"><Trash2 /></Button><Button type="button" variant="ghost" size="icon-sm" className="text-[#858a93] hover:text-white disabled:opacity-40" onClick={onUndo} disabled={!canUndo} aria-label="撤销" title="撤销"><RotateCcw /></Button></div></div></div>;
}

export function AgentHistory({ sessions, onSelectSession }: { sessions: AgentSessionItem[]; onSelectSession?: (sessionId: string) => void }) {
  return <div className="min-h-0 flex-1 overflow-y-auto">{sessions.length === 0 ? <Empty className="py-8"><EmptyHeader><EmptyMedia variant="icon"><Sparkles /></EmptyMedia><EmptyTitle>暂无历史会话</EmptyTitle></EmptyHeader></Empty> : sessions.map((session) => <button key={session.id} className="flex w-full flex-col gap-0.5 border-b border-[#2a2c30] px-3 py-2.5 text-left transition hover:bg-[#25272b]" onClick={() => onSelectSession?.(session.id)}><span className="truncate text-xs font-bold text-[#d9dadd]">{session.title}</span><span className="text-[10px] text-[#6b7079]">{new Date(session.updatedAt).toLocaleString("zh-CN")}</span></button>)}</div>;
}

export function AgentChatBody({ messages, preview, onSubmit, onApply, onCancel }: { messages: AgentMessage[]; preview: AgentOperationPreview | null; onSubmit: (text: string) => void; onApply: () => void; onCancel: () => void }) {
  return <MessageScrollerProvider autoScroll defaultScrollPosition="last-anchor"><MessageScroller className="min-h-0 flex-1"><MessageScrollerViewport className="px-4 py-3"><MessageScrollerContent className="gap-3 py-1">
    <MessageScrollerItem className="pb-1"><div className="flex gap-2 overflow-x-auto pb-2">{toolPresets.map((preset) => <button key={preset.id} type="button" className="shrink-0 rounded-md border border-[#303237] bg-[#202225] px-2.5 py-1 text-[10px] font-bold text-[#9ca0a8] hover:bg-[#2a2c30]" onClick={() => onSubmit(preset.prompt)}>{preset.icon} {preset.label}</button>)}</div></MessageScrollerItem>
    {messages.length === 0 ? <MessageScrollerItem><Empty className="py-6"><EmptyHeader><EmptyMedia variant="icon"><Sparkles /></EmptyMedia><EmptyTitle>我能帮你做什么？</EmptyTitle></EmptyHeader><EmptyContent className="max-w-md"><div className="grid w-full grid-cols-3 gap-2">{capabilityCards.map((card) => <div key={card.title} className="rounded-lg border border-[#303237] bg-[#202225] p-3 text-left"><div className="text-lg">{card.icon}</div><div className="mt-1 text-xs font-bold text-[#c7cad0]">{card.title}</div><div className="mt-0.5 text-[10px] text-[#777c85]">{card.desc}</div></div>)}</div><div className="grid w-full gap-2 pt-2">{agentSuggestions.map((item) => <button key={item.label} type="button" className="flex items-center justify-between rounded-lg border border-[#303237] bg-[#202225] px-3 py-2 text-left text-xs font-bold text-[#c7cad0] transition hover:border-[#555a63] hover:bg-[#272a2e] hover:text-white" onClick={() => onSubmit(item.prompt)}><span>{item.label}</span><span className="text-[#777c85]">↗</span></button>)}</div></EmptyContent></Empty></MessageScrollerItem> : messages.map((message) => <MessageScrollerItem key={message.id} messageId={message.id} scrollAnchor={message.role === "user"}><Message align={message.role === "user" ? "end" : "start"}><MessageContent><Bubble variant={message.role === "user" ? "default" : "secondary"} align={message.role === "user" ? "end" : "start"} className="max-w-[92%]"><BubbleContent className="text-xs leading-5">{message.role === "assistant" ? renderRichText(message.text) : message.text}</BubbleContent></Bubble></MessageContent></Message></MessageScrollerItem>)}
    {preview ? <MessageScrollerItem><AgentPreviewCard preview={preview} onApply={onApply} onCancel={onCancel} /></MessageScrollerItem> : null}
  </MessageScrollerContent></MessageScrollerViewport><MessageScrollerButton /></MessageScroller></MessageScrollerProvider>;
}

function AgentPreviewCard({ preview, onApply, onCancel }: { preview: AgentOperationPreview; onApply: () => void; onCancel: () => void }) {
  return <div className="rounded-xl border border-[#34373d] bg-[#202124] p-3 shadow-[0_18px_60px_rgba(0,0,0,0.22)]" data-agent-preview><div className="flex items-start justify-between gap-3"><div><div className="text-xs font-black text-[#f1f1f2]">操作预览</div><div className="mt-1 text-[11px] leading-4 text-[#858a93]">确认后再同步到画布。</div></div><Badge variant="secondary">待确认</Badge></div><div className="mt-3 flex flex-col gap-2">{preview.operations.map((operation) => <div key={operation.id} className="rounded-lg border border-[#303237] bg-[#18191b] p-2.5"><div className="flex gap-2.5"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-white/40 shadow-[0_0_0_3px_rgba(255,255,255,0.08)]" /><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><span className="truncate text-xs font-bold text-[#e0e1e4]">{operation.title}</span>{operation.confirmRequired ? <Badge variant="outline" className="shrink-0 text-[10px]">需确认</Badge> : null}</div><div className="mt-1 text-[11px] leading-5 text-[#9ca0a8]">{operation.summary}</div></div></div></div>)}</div><div className="mt-3 flex gap-2"><Button size="sm" className="h-8 flex-1 justify-center text-xs font-bold" onClick={onApply}><Check data-icon="inline-start" />{preview.operations.some((operation) => operation.confirmRequired) ? "确认并应用" : "应用"}</Button><Button size="sm" variant="outline" className="h-8 text-xs font-bold" onClick={onCancel}><X data-icon="inline-start" />取消</Button></div></div>;
}

export function AgentPanelComposer({ draft, mentions, mentionSuggestions, lastUserMessage, contextTitle, inputRef, onDraftChange, onDraftKeyDown, onMention, onRemoveMention, onSubmit, onQuickSubmit, onRetry, onDrop, onInputEscape }: {
  draft: string; mentions: AgentMentionItem[]; mentionSuggestions: AgentMentionItem[]; lastUserMessage: AgentMessage | null; contextTitle?: string | null; inputRef: RefObject<HTMLInputElement | null>; onDraftChange: (value: string) => void; onDraftKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void; onMention: (item: AgentMentionItem) => void; onRemoveMention: (id: string) => void; onSubmit: () => void; onQuickSubmit: (text: string) => void; onRetry: () => void; onDrop: (event: DragEvent<HTMLFormElement>) => void; onInputEscape?: () => void;
}) {
  // 与节点下方 Composer 共用壳（LibTV §11.22.3）：panel 变体 surface + 覆盖式 placeholder
  // + 32px 控件钮 + 白底发送钮；Enter 有建议时选词、无建议时走原生 form 提交。
  return <form className="shrink-0 p-2" onDragOver={(event) => event.preventDefault()} onDrop={onDrop} onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
    <ComposerSurface variant="panel" data-agent-composer>
      {mentions.length > 0 ? <div className="flex flex-wrap gap-1.5 px-2 pt-2">{mentions.map((mention) => <ComposerChip key={mention.id} label={mention.label} kind={mention.kind} onRemove={() => onRemoveMention(mention.id)} />)}</div> : null}
      <div className="relative px-2 pt-2">
        <ComposerInputArea className="min-h-16 rounded-xl p-2" placeholder={contextTitle ? `围绕「${contextTitle}」告诉 Agent 下一步…` : "开始你的创作，或者 @ 引用工作流/节点/资源"} showPlaceholder={!draft}>
          <input ref={inputRef} name="agent-prompt" autoComplete="off" value={draft} onChange={(event) => onDraftChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape" && onInputEscape) { event.preventDefault(); onInputEscape(); return; } onDraftKeyDown(event); }} className="w-full bg-transparent text-[14px] leading-[25.2px] text-[#f7f7f7] outline-none" aria-label="Agent 输入" />
        </ComposerInputArea>
        {mentionSuggestions.length > 0 ? <div className="absolute bottom-full left-2 z-20 mb-1 w-56 overflow-hidden rounded-lg border border-[#34373d] bg-[#1b1d20] shadow-[0_12px_34px_rgba(0,0,0,0.38)]">{mentionSuggestions.map((item) => <button key={item.id} type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-[#d9dadd] hover:bg-[#292c31]" onClick={() => onMention(item)}><span className="truncate">@{item.label}</span><span className="shrink-0 text-[10px] text-[#777c85]">{item.kind}</span></button>)}</div> : null}
      </div>
      <ComposerControls className="px-2 pb-2">
        <ComposerIconButton label="分析画布" onClick={() => onQuickSubmit("帮我分析当前画布状态")}><Plus /></ComposerIconButton>
        <ComposerIconButton label="重新发送上一条" onClick={onRetry} disabled={!lastUserMessage}><RefreshCw /></ComposerIconButton>
        <div className="min-w-0 flex-1" />
        <ComposerSendButton label="发送给 Agent" disabled={!draft.trim() && mentions.length === 0} />
      </ComposerControls>
    </ComposerSurface>
  </form>;
}

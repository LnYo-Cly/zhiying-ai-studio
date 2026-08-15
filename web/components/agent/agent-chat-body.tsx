"use client";

// 聊天主体：AI Elements conversation/message 渲染消息栈 + parts，
// ask_user 问卷走 confirmation，空态走 suggestion。

import { useState } from "react";
import { Sparkles } from "lucide-react";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AskUserPending } from "@/lib/zhiying/studio-agent/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
import { Suggestions, Suggestion } from "@/components/ai-elements/suggestion";
import { Confirmation, ConfirmationAction, ConfirmationActions, ConfirmationTitle } from "@/components/ai-elements/confirmation";
import { AgentMessageParts } from "./agent-message-parts";
import { AgentPreviewTask } from "./agent-preview-task";
import { agentSuggestions, type AgentLiveRun, type AgentSessionItem } from "./agent-panel-types";

export function AgentHistory({ sessions, selectedId, onSelectSession }: { sessions: AgentSessionItem[]; selectedId?: string | null; onSelectSession?: (sessionId: string) => void }) {
  return <div className="min-h-0 flex-1 overflow-y-auto">{sessions.length === 0 ? <Empty className="py-8"><EmptyHeader><EmptyMedia variant="icon"><Sparkles /></EmptyMedia><EmptyTitle>暂无历史会话</EmptyTitle></EmptyHeader></Empty> : sessions.map((session) => <button key={session.id} aria-current={session.id === selectedId ? "true" : undefined} className={`flex w-full flex-col gap-0.5 border-b border-[#2a2c30] px-3 py-2.5 text-left transition hover:bg-[#25272b] ${session.id === selectedId ? "bg-[#25272b]" : ""}`} onClick={() => onSelectSession?.(session.id)}><span className="truncate text-xs font-bold text-[#d9dadd]">{session.title}</span><span className="text-[10px] text-[#6b7079]">{new Date(session.updatedAt).toLocaleString("zh-CN")}</span></button>)}</div>;
}

export function AgentChatBody({ messages, liveRun, preview, pendingAskUser, onAskUserAnswer, onSubmit, onApply, onCancel }: {
  messages: AgentMessage[]; liveRun?: AgentLiveRun | null; preview: AgentOperationPreview | null; pendingAskUser?: AskUserPending | null; onAskUserAnswer?: (optionId?: string, freeText?: string) => void; onSubmit: (text: string) => void; onApply: () => void; onCancel: () => void;
}) {
  return <Conversation className="min-h-0 flex-1"><ConversationContent className="gap-3 px-4 py-3">
    {messages.length === 0 && !liveRun ? <EmptyState onSubmit={onSubmit} /> : null}
    {messages.map((message) => <MessageRow key={message.id} message={message} />)}
    {liveRun ? <LiveRunRow liveRun={liveRun} /> : null}
    {preview ? <AgentPreviewTask preview={preview} onApply={onApply} onCancel={onCancel} /> : null}
    {pendingAskUser ? <AskUserConfirmation askUser={pendingAskUser} onAnswer={onAskUserAnswer} /> : null}
  </ConversationContent><ConversationScrollButton /></Conversation>;
}

function EmptyState({ onSubmit }: { onSubmit: (text: string) => void }) {
  return <Empty className="py-6"><EmptyHeader><EmptyMedia variant="icon"><Sparkles /></EmptyMedia><EmptyTitle>我能帮你做什么？</EmptyTitle></EmptyHeader><EmptyContent className="max-w-md">
    <Suggestions className="flex-wrap">{agentSuggestions.map((item) => <Suggestion key={item.label} suggestion={item.prompt} onClick={onSubmit}>{item.label}</Suggestion>)}</Suggestions>
  </EmptyContent></Empty>;
}

function MessageRow({ message }: { message: AgentMessage }) {
  const isUser = message.role === "user";
  return <Message from={isUser ? "user" : "assistant"}><MessageContent>
    {message.parts?.length ? <AgentMessageParts parts={message.parts} /> : <div className="whitespace-pre-wrap text-xs leading-5">{message.text}</div>}
  </MessageContent></Message>;
}

function LiveRunRow({ liveRun }: { liveRun: AgentLiveRun }) {
  const { state } = liveRun;
  if (!state.parts.length && state.phase === "streaming") return <Message from="assistant"><MessageContent><span className="animate-pulse text-xs text-muted-foreground">思考中…</span></MessageContent></Message>;
  if (!state.parts.length) return null;
  return <Message from="assistant"><MessageContent><AgentMessageParts parts={state.parts} /></MessageContent></Message>;
}

function AskUserConfirmation({ askUser, onAnswer }: { askUser: AskUserPending; onAnswer?: (optionId?: string, freeText?: string) => void }) {
  const [freeText, setFreeText] = useState("");
  const allowFreeText = askUser.request?.allowFreeText ?? true;
  return <Confirmation state="approval-requested" approval={{ id: askUser.id }} className="rounded-xl">
    <ConfirmationTitle className="text-xs font-semibold">需要确认：{askUser.request?.question || "请选择"}</ConfirmationTitle>
    <ConfirmationActions>
      {(askUser.request?.options ?? []).map((option) => <ConfirmationAction key={option.id} size="sm" className="h-8 px-2.5 text-xs font-bold" onClick={() => onAnswer?.(option.id)}>{option.label}</ConfirmationAction>)}
      {allowFreeText ? <>
        <Input value={freeText} onChange={(event) => setFreeText(event.target.value)} placeholder="自由回答…" className="h-8 w-40 text-xs" onKeyDown={(event) => { if (event.key === "Enter" && freeText.trim()) { event.preventDefault(); onAnswer?.(undefined, freeText.trim()); } }} />
        <Button size="sm" className="h-8 px-2.5 text-xs font-bold" disabled={!freeText.trim()} onClick={() => onAnswer?.(undefined, freeText.trim())}>发送</Button>
      </> : null}
    </ConfirmationActions>
  </Confirmation>;
}

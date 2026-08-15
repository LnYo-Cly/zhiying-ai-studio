"use client";

import { type DragEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import type { AgentMessage } from "@/lib/zhiying/agent-operation-model";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AgentChatBody, AgentHistory } from "./agent-chat-body";
import { AgentPanelComposer } from "./agent-panel-composer";
import { AgentPanelHeader } from "./agent-panel-header";
import type { AgentMentionItem, AgentPanelProps } from "./agent-panel-types";
import type { AgentSendAttachment } from "@/lib/zhiying/studio-agent/types";

export type { AgentMentionItem } from "./agent-panel-types";

export function AgentPanel({
  messages, liveRun, preview, pendingAskUser, onAskUserAnswer, canUndo, onSubmit, attachableNode, selectedSessionId, onApply, onCancel, onClear, onUndo, contextTitle, focusToken, mentionItems = [], presetMentions, onInputEscape, sessions, onSelectSession, models = [], currentModel, onSwitchModel,
}: AgentPanelProps) {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState<"chat" | "history">("chat");
  const [mentions, setMentions] = useState<AgentMentionItem[]>([]);
  // 结构化附件（契约 §2.4）：随消息提交，后端注入 agent 引用上下文。
  const [attachments, setAttachments] = useState<AgentSendAttachment[]>([]);
  // 外部注入的预置 mention（跟随节点 / 添加到Chat 的多选）：变化时合并去重。
  useEffect(() => {
    if (!presetMentions || !presetMentions.length) return;
    setMentions((current) => {
      const ids = new Set(current.map((mention) => mention.id));
      return [...current, ...presetMentions.filter((mention) => !ids.has(mention.id))];
    });
  }, [presetMentions]);
  const mentionQuery = draft.match(/@([^\s@]*)$/u)?.[1] ?? null;
  const mentionSuggestions = useMemo(() => {
    const query = mentionQuery?.toLowerCase() ?? "";
    return mentionQuery === null ? [] : mentionItems.filter((item) => item.label.toLowerCase().includes(query) || item.kind.toLowerCase().includes(query)).slice(0, 6);
  }, [mentionItems, mentionQuery]);
  const lastUserMessage = useMemo<AgentMessage | null>(() => [...messages].reverse().find((message) => message.role === "user") ?? null, [messages]);
  const lastAssistantTokens = useMemo(() => [...messages].reverse().find((message) => message.role === "assistant")?.tokenInput ?? null, [messages]);

  useEffect(() => { if (focusToken) inputRef.current?.focus(); }, [focusToken]);

  function addMention(item: AgentMentionItem) {
    setMentions((current) => current.some((mention) => mention.id === item.id) ? current : [...current, item]);
    setDraft((current) => current.replace(/@([^\s@]*)$/u, ""));
    inputRef.current?.focus();
  }

  function submitPrompt() {
    const text = draft.trim();
    const prefix = mentions.map((mention) => `@${mention.label}`).join(" ");
    const payload = [prefix, text].filter(Boolean).join(" ").trim();
    if (!payload && !attachments.length) return;
    onSubmit(payload, attachments.length ? attachments : undefined);
    setDraft("");
    setMentions([]);
    setAttachments([]);
  }

  function addNodeAttachment() {
    if (!attachableNode) return;
    setAttachments((current) => current.some((item) => item.nodeId === attachableNode.id) ? current : [...current, { kind: "node", nodeId: attachableNode.id }]);
    inputRef.current?.focus();
  }

  function handleDrop(event: DragEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = event.dataTransfer.getData("application/x-zhiying-node") || event.dataTransfer.getData("application/x-zhiying-asset");
    const item = mentionItems.find((mention) => mention.id === id);
    if (item) addMention(item);
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Backspace" && !draft && mentions.length) { event.preventDefault(); setMentions((current) => current.slice(0, -1)); }
    if (event.key === "Enter" && mentionSuggestions[0]) { event.preventDefault(); addMention(mentionSuggestions[0]); }
  }

  const composerStatus = liveRun && (liveRun.state.phase === "idle" || liveRun.state.phase === "streaming") ? "streaming" : undefined;

  return <div className="dark flex size-full min-h-0 flex-col bg-[#18191b] text-[#f1f1f2]">
    <AgentPanelHeader models={models} currentModel={currentModel} onSwitchModel={onSwitchModel} onClear={onClear} onUndo={onUndo} canUndo={canUndo} usedTokens={lastAssistantTokens} />
    <Tabs value={tab} onValueChange={(value) => setTab(value as "chat" | "history")} className="flex min-h-0 flex-1 flex-col gap-0">
      <TabsList variant="line" className="h-auto w-full justify-center gap-0 rounded-none border-b border-[#2a2c30] p-0"><TabsTrigger value="chat" className="flex-1 py-2 text-xs font-bold">对话</TabsTrigger><TabsTrigger value="history" className="flex-1 py-2 text-xs font-bold">历史</TabsTrigger></TabsList>
      <TabsContent value="chat" className="flex min-h-0 flex-1 flex-col"><AgentChatBody messages={messages} liveRun={liveRun} preview={preview} pendingAskUser={pendingAskUser} onAskUserAnswer={onAskUserAnswer} onSubmit={onSubmit} onApply={onApply} onCancel={onCancel} /></TabsContent>
      <TabsContent value="history" className="flex min-h-0 flex-1 flex-col"><AgentHistory sessions={sessions ?? []} selectedId={selectedSessionId ?? null} onSelectSession={(id) => { onSelectSession?.(id); setTab("chat"); }} /></TabsContent>
    </Tabs>
    <AgentPanelComposer
      draft={draft} mentions={mentions} mentionSuggestions={mentionSuggestions} lastUserMessage={lastUserMessage}
      contextTitle={contextTitle || (composerStatus ? "思考中…" : null)} status={composerStatus} inputRef={inputRef}
      onDraftChange={setDraft} onTextareaKeyDown={handleTextareaKeyDown} onMention={addMention}
      onRemoveMention={(id) => setMentions((current) => current.filter((item) => item.id !== id))}
      attachments={attachments} attachableNode={attachableNode ?? null} onAddNodeAttachment={addNodeAttachment}
      onRemoveAttachment={(nodeId) => setAttachments((current) => current.filter((item) => item.nodeId !== nodeId))}
      onSubmit={submitPrompt} onQuickSubmit={(text) => onSubmit(text)}
      onRetry={() => { if (lastUserMessage) onSubmit(lastUserMessage.text); }}
      onDrop={handleDrop} onInputEscape={onInputEscape}
    />
  </div>;
}

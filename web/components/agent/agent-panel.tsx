"use client";

import { type DragEvent, useEffect, useMemo, useRef, useState } from "react";
import type { AgentMessage } from "@/lib/zhiying/agent-operation-model";
import { AgentChatBody, AgentHistory, AgentPanelComposer, AgentPanelHeader, AgentPanelTabs } from "./agent-panel-sections";
import type { AgentMentionItem, AgentPanelProps } from "./agent-panel-types";

export type { AgentMentionItem } from "./agent-panel-types";

export function AgentPanel({
  messages, preview, canUndo, onSubmit, onApply, onCancel, onClear, onUndo, contextTitle, focusToken, mentionItems = [], sessions, onSelectSession, models = [], currentModel, onSwitchModel,
}: AgentPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState<"chat" | "history">("chat");
  const [mentions, setMentions] = useState<AgentMentionItem[]>([]);
  const [showModelDropdown, setShowModelDropdown] = useState(false);
  const mentionQuery = draft.match(/@([^\s@]*)$/u)?.[1] ?? null;
  const mentionSuggestions = useMemo(() => {
    const query = mentionQuery?.toLowerCase() ?? "";
    return mentionQuery === null ? [] : mentionItems.filter((item) => item.label.toLowerCase().includes(query) || item.kind.toLowerCase().includes(query)).slice(0, 6);
  }, [mentionItems, mentionQuery]);
  const lastUserMessage = useMemo<AgentMessage | null>(() => [...messages].reverse().find((message) => message.role === "user") ?? null, [messages]);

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
    if (!payload) return;
    onSubmit(payload);
    setDraft("");
    setMentions([]);
  }

  function handleDrop(event: DragEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = event.dataTransfer.getData("application/x-zhiying-node") || event.dataTransfer.getData("application/x-zhiying-asset");
    const item = mentionItems.find((mention) => mention.id === id);
    if (item) addMention(item);
  }

  function handleDraftKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !draft && mentions.length) { event.preventDefault(); setMentions((current) => current.slice(0, -1)); }
    if (event.key === "Enter" && mentionSuggestions[0]) { event.preventDefault(); addMention(mentionSuggestions[0]); }
  }

  return <div className="flex size-full min-h-0 flex-col bg-[#18191b] text-[#f1f1f2]"><AgentPanelHeader models={models} currentModel={currentModel} onSwitchModel={onSwitchModel} showModelDropdown={showModelDropdown} setShowModelDropdown={setShowModelDropdown} onClear={onClear} onUndo={onUndo} canUndo={canUndo} /><AgentPanelTabs tab={tab} setTab={setTab} />{tab === "history" ? <AgentHistory sessions={sessions ?? []} onSelectSession={(id) => { onSelectSession?.(id); setTab("chat"); }} /> : <AgentChatBody messages={messages} preview={preview} onSubmit={onSubmit} onApply={onApply} onCancel={onCancel} />}<AgentPanelComposer draft={draft} mentions={mentions} mentionSuggestions={mentionSuggestions} lastUserMessage={lastUserMessage} contextTitle={contextTitle} inputRef={inputRef} onDraftChange={setDraft} onDraftKeyDown={handleDraftKeyDown} onMention={addMention} onRemoveMention={(id) => setMentions((current) => current.filter((item) => item.id !== id))} onSubmit={submitPrompt} onQuickSubmit={onSubmit} onRetry={() => { if (lastUserMessage) onSubmit(lastUserMessage.text); }} onDrop={handleDrop} /></div>;
}

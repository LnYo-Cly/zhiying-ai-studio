"use client";

import { type DragEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import type { AgentMessage } from "@/lib/zhiying/agent-operation-model";
import { DIRECTOR_AUTO_ID, withDirectorPersona, type DirectorQuickAction } from "@/lib/zhiying/director-persona";
import { AgentChatBody } from "./agent-chat-body";
import { AgentDirectorBar } from "./agent-director-bar";
import { AgentPanelComposer } from "./agent-panel-composer";
import { AgentPanelHeader, type AgentPanelStatus } from "./agent-panel-header";
import { AgentSessionList } from "./agent-session-list";
import type { AgentMentionItem, AgentPanelProps } from "./agent-panel-types";
import type { AgentSendAttachment } from "@/lib/zhiying/studio-agent/types";
import { uploadPasteImageAttachment } from "@/lib/zhiying/paste-attachment";

export type { AgentMentionItem } from "./agent-panel-types";

export function AgentPanel({
  messages, liveRun, preview, pendingAskUser, pendingAsync, onAskUserAnswer, busy, canUndo, onSubmit, onUseSkill, sessionSkills, onRemoveSkill, attachableNode, selectedSessionId, sessionTitle, onRenameSession, onClose, onApply, onCancel, onApproveSession, opsAutoApprove, onDisableAutoApprove, onNewSession, onUndo, contextTitle, focusToken, mentionItems = [], presetMentions, onInputEscape, sessions, onSelectSession, onArchiveSession, onRestoreSession, models = [], currentModel, onSwitchModel, onRetryLast, onCancelRun, onRestoreMessage, prefill, projectId,
  onSelectSkill, onOpsAutoApproveChange,
}: AgentPanelProps) {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const [tab, setTab] = useState<"chat" | "history">("chat");
  const [draft, setDraft] = useState("");
  const [mentions, setMentions] = useState<AgentMentionItem[]>([]);
  // 结构化附件（契约 §2.4）：随消息提交，后端注入 agent 引用上下文。
  const [attachments, setAttachments] = useState<AgentSendAttachment[]>([]);
  // 贴图上传在途数：>0 时禁止提交，避免附件未就绪就把消息发出去。
  const [pendingImageUploads, setPendingImageUploads] = useState(0);
  // LibTV1.5 导演分身人格（纯前端预设）：localStorage 记忆，提交时作前缀注入。
  const [personaId, setPersonaId] = useState<string>(() =>
    typeof window !== "undefined" ? window.localStorage.getItem("zhiying.agent.director-persona") ?? DIRECTOR_AUTO_ID : DIRECTOR_AUTO_ID);
  const changePersona = (id: string) => {
    setPersonaId(id);
    try { window.localStorage.setItem("zhiying.agent.director-persona", id); } catch { /* 私有模式等 */ }
  };
  const prefillToken = prefill?.token ?? 0;
  const prefillText = prefill?.text ?? "";
  const prefillAttachments = prefill?.attachments;
  useEffect(() => {
    if (!prefillToken) return;
    setDraft(prefillText);
    setMentions([]);
    setAttachments(prefillAttachments ?? []);
    inputRef.current?.focus();
  }, [prefillAttachments, prefillText, prefillToken]);
  // 外部注入的预置 mention（跟随节点 / 添加到Chat 的多选）：变化时合并去重。
  useEffect(() => {
    if (!presetMentions || !presetMentions.length) return;
    setMentions((current) => {
      const ids = new Set(current.map((mention) => mention.id));
      return [...current, ...presetMentions.filter((mention) => !ids.has(mention.id))];
    });
  }, [presetMentions]);
  const mentionQuery = draft.match(/@([^\s@]*)$/u)?.[1] ?? null;
  const [mentionDismissed, setMentionDismissed] = useState(false);
  const mentionSuggestions = useMemo(() => {
    const query = mentionQuery?.toLowerCase() ?? "";
    return mentionQuery === null || mentionDismissed ? [] : mentionItems.filter((item) => item.label.toLowerCase().includes(query) || item.kind.toLowerCase().includes(query)).slice(0, 6);
  }, [mentionItems, mentionQuery, mentionDismissed]);
  // combobox 高亮索引：建议列表变化时复位到第一项。
  const [mentionIndex, setMentionIndex] = useState(0);
  useEffect(() => { setMentionIndex(0); setMentionDismissed(false); }, [mentionQuery, mentionItems]);
  const lastUserMessage = useMemo<AgentMessage | null>(() => [...messages].reverse().find((message) => message.role === "user") ?? null, [messages]);
  const lastAssistantTokens = useMemo(() => [...messages].reverse().find((message) => message.role === "assistant")?.tokenInput ?? null, [messages]);

  useEffect(() => { if (focusToken) inputRef.current?.focus(); }, [focusToken]);

  function addMention(item: AgentMentionItem) {
    setMentions((current) => current.some((mention) => mention.id === item.id) ? current : [...current, item]);
    setDraft((current) => current.replace(/@([^\s@]*)$/u, ""));
    inputRef.current?.focus();
  }

  function submitPrompt() {
    if (busy || pendingAskUser || liveRun || preview || pendingAsync) return;
    const text = draft.trim();
    const prefix = mentions.map((mention) => `@${mention.label}`).join(" ");
    const payload = [prefix, text].filter(Boolean).join(" ").trim();
    if (!payload && !attachments.length) return;
    onSubmit(withDirectorPersona(payload, personaId), attachments.length ? attachments : undefined);
    setDraft("");
    setMentions([]);
    setAttachments([]);
  }

  /** 快捷动作：草稿非空直接带文本提交；空草稿填入指令前缀 + 自动挂剧本 chip，留给用户补一句。 */
  function runQuickAction(action: DirectorQuickAction) {
    if (busy || pendingAskUser || liveRun || preview || pendingAsync) return;
    const scriptMention = mentionItems.find((item) => item.kind === "剧本" && !mentions.some((m) => m.id === item.id));
    const merged = scriptMention ? [...mentions, scriptMention] : mentions;
    const typed = draft.trim();
    if (!typed) {
      setMentions(merged);
      setDraft(action.draftPrefix);
      inputRef.current?.focus();
      return;
    }
    const prefix = merged.map((mention) => `@${mention.label}`).join(" ");
    const payload = [prefix, `${action.draftPrefix}${typed}`].filter(Boolean).join(" ");
    onSubmit(withDirectorPersona(payload, personaId), attachments.length ? attachments : undefined);
    setDraft("");
    setMentions([]);
    setAttachments([]);
  }

  function addNodeAttachment() {
    if (!attachableNode) return;
    setAttachments((current) => current.some((item) => item.nodeId === attachableNode.id) ? current : [...current, { kind: "node", nodeId: attachableNode.id }]);
    inputRef.current?.focus();
  }

  // Ctrl+V 贴图：上传为 reference_image 项目资产后追加 asset 附件；失败即丢弃，不留半成 chip。
  function handlePasteImages(files: File[]) {
    if (!projectId) return;
    setPendingImageUploads((count) => count + 1);
    void Promise.all(files.map((file) => uploadPasteImageAttachment(projectId, file)))
      .then((uploaded) => setAttachments((current) => [...current, ...uploaded]))
      .catch(() => {})
      .finally(() => setPendingImageUploads((count) => count - 1));
  }

  function handleDrop(event: DragEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = event.dataTransfer.getData("application/x-zhiying-node") || event.dataTransfer.getData("application/x-zhiying-asset");
    const item = mentionItems.find((mention) => mention.id === id);
    if (item) addMention(item);
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // IME 组词中的按键不属于提交/导航（含 key === "Enter" && isComposing）——
    // 此前未查 isComposing，中文输入法组词确认回车会误触 mention 选中（吞字）。
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Backspace" && !draft && mentions.length) { event.preventDefault(); setMentions((current) => current.slice(0, -1)); }
    // combobox 键盘（WAI-ARIA）：↑↓ 循环高亮、Enter 选中、Esc 清除 @query 关闭。
    if (mentionSuggestions.length) {
      if (event.key === "ArrowDown") { event.preventDefault(); setMentionIndex((i) => (i + 1) % mentionSuggestions.length); return; }
      if (event.key === "ArrowUp") { event.preventDefault(); setMentionIndex((i) => (i - 1 + mentionSuggestions.length) % mentionSuggestions.length); return; }
      if (event.key === "Enter") { event.preventDefault(); addMention(mentionSuggestions[Math.min(mentionIndex, mentionSuggestions.length - 1)]); return; }
      if (event.key === "Escape") { event.preventDefault(); setDraft((current) => current.replace(/@([^\s@]*)$/u, "")); return; }
    } else if (event.key === "Escape" && onInputEscape) {
      event.preventDefault(); onInputEscape(); return;
    }
  }

  const streaming = Boolean(liveRun && (liveRun.state.phase === "idle" || liveRun.state.phase === "streaming"));
  const composerStatus = streaming ? "streaming" : busy || pendingAskUser || preview || pendingAsync ? "submitted" : undefined;
  const lockedHint = pendingAskUser ? "请先完成问卷" : preview ? "请先处理待审批提议" : pendingAsync ? "生成任务进行中…" : composerStatus ? "思考中…" : null;
  // 可取消目标：进行中的 liveRun 或挂起的 ASYNC wait（其 runId 即取消目标，契约 §10.3）。
  const canStopRun = Boolean(liveRun?.runId ?? pendingAsync?.runId);

  // F1 头部连接状态：重连 > 流式 > 等待回答/审批 > 忙 > 就绪。
  const panelStatus: AgentPanelStatus = liveRun?.reconnectingAttempt
    ? { kind: "reconnecting", attempt: liveRun.reconnectingAttempt }
    : streaming ? { kind: "streaming" }
    : pendingAskUser || preview || pendingAsync ? { kind: "waiting" }
    : busy ? { kind: "busy" }
    : { kind: "idle" };

  function selectSession(id: string) {
    onSelectSession?.(id);
    setTab("chat");
  }

  return <div className="flex size-full min-h-0 flex-col bg-surface-panel text-ink">
    <AgentPanelHeader title={sessionTitle} status={panelStatus} onRenameSession={onRenameSession} onNewSession={onNewSession} onUndo={onUndo} canUndo={canUndo && !busy && !liveRun} onClose={onClose} />
    <div role="tablist" aria-label="Agent 面板" className="flex shrink-0 items-center gap-1 border-b border-line-soft bg-surface-input px-4 pb-1.5">
      {([["chat", "对话"], ["history", "历史"]] as const).map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={tab === value}
          className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${tab === value ? "bg-surface-card text-ink" : "text-ink-muted hover:text-ink"}`}
          onClick={() => setTab(value)}
        >{label}</button>
      ))}
    </div>
    {opsAutoApprove ? (
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line-soft bg-surface-input px-4 py-1.5" role="status">
        <span className="text-[11px] text-ink-muted">本会话内 Agent 画布操作将自动应用</span>
        <button type="button" className="text-[11px] font-bold text-ink-soft underline-offset-2 hover:underline" onClick={onDisableAutoApprove}>关闭</button>
      </div>
    ) : null}
    {tab === "history" ? (
      <div className="min-h-0 flex-1 overflow-y-auto"><AgentSessionList sessions={sessions ?? []} selectedSessionId={selectedSessionId} onSelectSession={selectSession} onArchiveSession={onArchiveSession} onRestoreSession={onRestoreSession} /></div>
    ) : (
      <AgentChatBody messages={messages} liveRun={liveRun} preview={preview} pendingAskUser={pendingAskUser} pendingAsync={pendingAsync} onAskUserAnswer={onAskUserAnswer} onSubmit={onSubmit} onUseSkill={onUseSkill} onApply={onApply} onCancel={onCancel} onApproveSession={onApproveSession} onRetryLast={onRetryLast} onCancelRun={onCancelRun} onRestoreMessage={onRestoreMessage} />
    )}
    <AgentPanelComposer
      draft={draft} mentions={mentions} mentionSuggestions={mentionSuggestions} mentionIndex={mentionIndex} onMentionIndexChange={setMentionIndex} onDismissMentions={() => setMentionDismissed(true)} lastUserMessage={lastUserMessage}
      contextTitle={contextTitle} lockedHint={lockedHint} status={composerStatus} inputRef={inputRef}
      onDraftChange={setDraft} onTextareaKeyDown={handleTextareaKeyDown} onMention={addMention}
      onRemoveMention={(id) => setMentions((current) => current.filter((item) => item.id !== id))}
      attachments={attachments} mentionItems={mentionItems} attachableNode={attachableNode ?? null} onAddNodeAttachment={addNodeAttachment}
      sessionSkills={sessionSkills} onSelectSkill={onSelectSkill} onRemoveSkill={onRemoveSkill} onQuickUseSkill={onUseSkill}
      models={models} currentModel={currentModel} onSwitchModel={onSwitchModel} usedTokens={lastAssistantTokens}
      onStop={canStopRun ? onCancelRun : undefined}
      opsAutoApprove={opsAutoApprove} onOpsAutoApproveChange={onOpsAutoApproveChange}
      onPasteImages={projectId && projectId !== "local-canvas" ? handlePasteImages : undefined}
      attachmentsUploading={pendingImageUploads > 0}
      onRemoveAttachment={(attachment) => setAttachments((current) => current.filter((item) => item.kind !== attachment.kind || (item.kind === "asset" ? item.assetId !== attachment.assetId : item.nodeId !== attachment.nodeId)))}
      onSubmit={submitPrompt}
      onRetry={() => { if (!busy && !pendingAskUser && !liveRun && !preview && !pendingAsync && lastUserMessage) onSubmit(lastUserMessage.text); }}
      onDrop={handleDrop} onInputEscape={onInputEscape}
      directorBar={<AgentDirectorBar personaId={personaId} onPersonaChange={changePersona} onQuickAction={runQuickAction} actionsDisabled={Boolean(composerStatus)} />}
    />
  </div>;
}

"use client";

import { type DragEvent, useEffect, useMemo, useRef, useState } from "react";
import { DIRECTOR_AUTO_ID, withDirectorPersona, type DirectorQuickAction } from "@/lib/zhiying/director-persona";
import { AgentChatBody } from "./agent-chat-body";
import { AgentDirectorBar } from "./agent-director-bar";
import { AgentPanelComposer } from "./agent-panel-composer";
import { AgentQueuedMessages } from "./agent-queued-messages";
import { BatchProductionBoard } from "./batch-production-board";
import { useAgentBatch } from "./use-agent-batch";
import type { AgentComposerHandle } from "./use-agent-composer-editor";
import { attachmentToken, mentionToken, pendingUploadToken } from "./agent-composer-tokens";
import { AgentPanelHeader, type AgentPanelStatus } from "./agent-panel-header";
import { AgentSessionList } from "./agent-session-list";
import type { AgentPanelProps } from "./agent-panel-types";
import { uploadPasteImageAttachment } from "@/lib/zhiying/paste-attachment";
import { sumAgentUsage } from "@/lib/zhiying/agent-usage";

export type { AgentMentionItem } from "./agent-panel-types";

export function AgentPanel({
  messages, liveRun, preview, pendingAskUser, pendingAsync, onAskUserAnswer, busy, canUndo, onSubmit, onUseSkill, sessionSkills, onRemoveSkill, attachableNode, selectedSessionId, sessionTitle, onRenameSession, onClose, onApply, onCancel, onApproveSession, permissionMode, onDisableAutoApprove, onNewSession, onUndo, contextTitle, focusToken, mentionItems = [], presetMentions, onInputEscape, sessions, onSelectSession, onArchiveSession, onRestoreSession, models = [], currentModel, onSwitchModel, onRetryLast, onCancelRun, onRestoreMessage, prefill, projectId,
  onSelectSkill, onPermissionModeChange, planStrip, queuedMessages = [], onRemoveQueued, queuePaused = false, onResumeQueue,
  onSubmitBatch, batchHint, canvasNodeIds, onLocateNode, resolveItemNodeId,
}: AgentPanelProps) {
  // 宿主提供排队能力时，运行中仍可提交（问卷待答除外：答卷本身就是下一步输入）。
  const queueable = Boolean(onRemoveQueued) && !pendingAskUser;
  // 输入区单一事实源 = TipTap doc（行内 mention/附件/Skill token）；面板经句柄读写。
  const composerRef = useRef<AgentComposerHandle | null>(null);
  const [tab, setTab] = useState<"chat" | "history">("chat");
  // 贴图上传在途数：>0 时禁止提交，避免附件未就绪就把消息发出去。
  const [pendingImageUploads, setPendingImageUploads] = useState(0);
  const uploadSeqRef = useRef(0);
  // LibTV1.5 导演分身人格（纯前端预设）：localStorage 记忆，提交时作前缀注入。
  const [personaId, setPersonaId] = useState<string>(() =>
    typeof window !== "undefined" ? window.localStorage.getItem("zhiying.agent.director-persona") ?? DIRECTOR_AUTO_ID : DIRECTOR_AUTO_ID);
  const changePersona = (id: string) => {
    setPersonaId(id);
    try { window.localStorage.setItem("zhiying.agent.director-persona", id); } catch { /* 私有模式等 */ }
  };
  const lastAssistantTokens = useMemo(() => [...messages].reverse().find((message) => message.role === "assistant")?.tokenInput ?? null, [messages]);
  // 会话累计用量：单源取自已加载消息（与 /usage 接口同一批 agent_message 行），不额外发请求。
  const sessionUsage = useMemo(() => sumAgentUsage(messages), [messages]);
  // Y7-PR3 制作看板：会话级数据源（2 秒轮询，终态即停）；SSE 只提示生命周期。
  const batch = useAgentBatch({ sessionId: selectedSessionId, pendingAsync, hint: batchHint });

  useEffect(() => { if (focusToken) composerRef.current?.focus(); }, [focusToken]);

  function submitPrompt() {
    if (pendingImageUploads > 0) return;
    if (!queueable && (busy || pendingAskUser || liveRun || preview || pendingAsync)) return;
    const snap = composerRef.current?.snapshot();
    // text 已含行内 @mention（doc 序列化）；attachments 由 attachment 角色 token 派生（契约 §2.4）。
    const text = snap?.text.trim() ?? "";
    const attachments = snap?.attachments ?? [];
    if (!text && !attachments.length) return;
    onSubmit(withDirectorPersona(text, personaId), attachments.length ? attachments : undefined);
    composerRef.current?.resetDraft("");
  }

  /** 快捷动作：草稿非空直接带文本提交；空草稿填入指令前缀 + 自动挂剧本 token，留给用户补一句。 */
  function runQuickAction(action: DirectorQuickAction) {
    if (busy || pendingAskUser || liveRun || preview || pendingAsync) return;
    const snap = composerRef.current?.snapshot();
    const tokens = snap?.tokens ?? [];
    const scriptItem = mentionItems.find((item) => item.kind === "剧本" && !tokens.some((token) => token.id === item.id));
    const typed = snap?.text.trim() ?? "";
    if (!typed) {
      composerRef.current?.resetDraft(action.draftPrefix, scriptItem ? [...tokens, mentionToken(scriptItem)] : tokens);
      composerRef.current?.focus();
      return;
    }
    const payload = `${scriptItem ? `@${scriptItem.label} ` : ""}${action.draftPrefix}${typed}`;
    onSubmit(withDirectorPersona(payload, personaId), snap?.attachments.length ? snap.attachments : undefined);
    composerRef.current?.resetDraft("");
  }

  // Ctrl+V 贴图：先插占位 token，上传为 reference_image 项目资产后换 asset 附件 token；失败即清占位。
  function handlePasteImages(files: File[]) {
    if (!projectId) return;
    const seq = uploadSeqRef.current;
    uploadSeqRef.current += files.length;
    const pendingTokens = files.map((_, index) => pendingUploadToken(seq + index));
    composerRef.current?.addTokens(pendingTokens);
    setPendingImageUploads((count) => count + 1);
    void Promise.all(files.map((file) => uploadPasteImageAttachment(projectId, file)))
      .then((uploaded) => {
        composerRef.current?.removeTokens(pendingTokens.map((token) => token.id));
        composerRef.current?.addTokens(uploaded.map((attachment) => attachmentToken(attachment)));
      })
      .catch(() => { composerRef.current?.removeTokens(pendingTokens.map((token) => token.id)); })
      .finally(() => setPendingImageUploads((count) => count - 1));
  }

  function handleDrop(event: DragEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = event.dataTransfer.getData("application/x-zhiying-node") || event.dataTransfer.getData("application/x-zhiying-asset");
    const item = mentionItems.find((mention) => mention.id === id);
    if (item) {
      composerRef.current?.addTokens([mentionToken(item)]);
      composerRef.current?.focus();
    }
  }

  const streaming = Boolean(liveRun && (liveRun.state.phase === "idle" || liveRun.state.phase === "streaming"));
  const composerStatus = streaming ? "streaming" : busy || pendingAskUser || preview || pendingAsync ? "submitted" : undefined;
  const lockedHint = pendingAskUser ? "请先完成问卷" : preview ? "请先处理待审批提议" : pendingAsync ? "生成任务进行中…" : composerStatus ? "思考中…" : null;
  // 可取消目标：进行中的 liveRun 或挂起的 ASYNC wait（其 runId 即取消目标，契约 §10.3）。
  const canStopRun = Boolean(liveRun?.runId ?? pendingAsync?.runId);

  // 内联决策卡（审批/问卷）决议后整卡卸载，焦点会落回 body：记住这次卸载，等输入区解锁后归还。
  // 只归还给「确实丢了焦点」的情况（activeElement 是 body），不抢用户已经移走的焦点。
  const decisionSurfaceOpen = Boolean(preview || pendingAskUser);
  const decisionSurfaceWasOpen = useRef(decisionSurfaceOpen);
  const restoreComposerFocus = useRef(false);
  useEffect(() => {
    if (decisionSurfaceWasOpen.current && !decisionSurfaceOpen) restoreComposerFocus.current = true;
    decisionSurfaceWasOpen.current = decisionSurfaceOpen;
  }, [decisionSurfaceOpen]);
  useEffect(() => {
    if (!restoreComposerFocus.current || composerStatus) return;
    restoreComposerFocus.current = false;
    if (document.activeElement === document.body) composerRef.current?.focus();
  }, [composerStatus]);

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
    {permissionMode === "auto" ? (
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line-soft bg-surface-input px-4 py-1.5" role="status">
        <span className="text-[11px] text-ink-muted">本会话内 Agent 画布操作将自动应用</span>
        <button type="button" className="text-[11px] font-bold text-ink-soft underline-offset-2 hover:underline" onClick={onDisableAutoApprove}>关闭</button>
      </div>
    ) : null}
    {tab === "history" ? (
      <div className="min-h-0 flex-1 overflow-y-auto"><AgentSessionList sessions={sessions ?? []} selectedSessionId={selectedSessionId} onSelectSession={selectSession} onArchiveSession={onArchiveSession} onRestoreSession={onRestoreSession} /></div>
    ) : (
      <AgentChatBody messages={messages} liveRun={liveRun} preview={preview} pendingAskUser={pendingAskUser} pendingAsync={pendingAsync} onAskUserAnswer={onAskUserAnswer} onSubmit={onSubmit} onUseSkill={onUseSkill} onApply={onApply} onCancel={onCancel} onApproveSession={onApproveSession} onRetryLast={onRetryLast} onCancelRun={onCancelRun} onRestoreMessage={onRestoreMessage} sessionId={selectedSessionId} onSubmitBatch={onSubmitBatch} canvasNodeIds={canvasNodeIds} onLocateNode={onLocateNode} />
    )}
    {planStrip}
    {onRemoveQueued ? <AgentQueuedMessages items={queuedMessages} paused={queuePaused} onRemove={onRemoveQueued} onResume={onResumeQueue} /> : null}
    {tab === "chat" ? (
      <BatchProductionBoard
        detail={batch.detail}
        error={batch.error}
        onCancel={() => void batch.cancel()}
        onRetry={(index) => void batch.retry(index)}
        resolveItemNodeId={resolveItemNodeId}
        onLocateNode={onLocateNode}
      />
    ) : null}
    <AgentPanelComposer
      queueable={queueable}
      composerRef={composerRef}
      contextTitle={contextTitle} lockedHint={lockedHint} status={composerStatus}
      mentionItems={mentionItems} presetMentions={presetMentions} prefill={prefill}
      attachableNode={attachableNode ?? null}
      sessionSkills={sessionSkills} onSelectSkill={onSelectSkill} onRemoveSkill={onRemoveSkill}
      models={models} currentModel={currentModel} onSwitchModel={onSwitchModel} usedTokens={lastAssistantTokens} sessionUsage={sessionUsage}
      onStop={canStopRun ? onCancelRun : undefined}
      permissionMode={permissionMode} onPermissionModeChange={onPermissionModeChange}
      onPasteImages={projectId && projectId !== "local-canvas" ? handlePasteImages : undefined}
      attachmentsUploading={pendingImageUploads > 0}
      onSubmit={submitPrompt}
      onDrop={handleDrop} onInputEscape={onInputEscape}
      directorBar={<AgentDirectorBar personaId={personaId} onPersonaChange={changePersona} onQuickAction={runQuickAction} actionsDisabled={Boolean(composerStatus)} />}
    />
  </div>;
}

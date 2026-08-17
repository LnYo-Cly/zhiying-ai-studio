"use client";

// 会话 + 流式 run：sendMessage 即返 run+streamUrl（契约 §10.3），随后订阅 SSE
// 事件流（sse-client），经 run-stream-reducer 归并成 liveRun（parts 状态机），
// 终态时定稿为一条 assistant 消息。ask_user 轮询已删除，事件化驱动问卷。

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { getAccessToken, ensureSession } from "@/lib/auth/auth-client";
import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import type { AskUserAnswerInput, AskUserPending } from "@/lib/zhiying/studio-agent/client";
import { applyRunStreamEvent, initialRunStreamState, isTerminalRunEvent, type RunStreamState } from "@/lib/zhiying/studio-agent/run-stream-reducer";
import { subscribeRunEvents, type SseSubscription } from "@/lib/zhiying/studio-agent/sse-client";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { previewFromBackendWorkspaceOps, type AgentMessage, type AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import { textFromParts, type AgentLiveRun } from "@/components/agent/agent-panel-types";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { askUserDisplayText, loadSessionSnapshot, pickActiveSessionId, toSessionListItems, workspaceSnapshotPayload, type SessionListItem } from "./agent-session-history";

export { messagesFromHistory, previewFromAssistantContent, loadSessionSnapshot } from "./agent-session-history";

type Args = {
  initialPrompt: string;
  initialSessionId: string | null;
  seedWorkflow: WorkflowDocument;
  workflow: WorkflowDocument;
  selectedNodeId: WorkflowNodeId | null;
  currentModel: string;
  setCurrentModel: Dispatch<SetStateAction<string>>;
  setAgentPreview: Dispatch<SetStateAction<AgentOperationPreview | null>>;
  setBanner: (value: string) => void;
};

export function useAgentSession({ initialPrompt, initialSessionId, seedWorkflow, workflow, selectedNodeId, currentModel, setCurrentModel, setAgentPreview, setBanner }: Args) {
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [studioSessionId, setStudioSessionId] = useState<string | null>(initialSessionId);
  const [pendingAskUser, setPendingAskUser] = useState<AskUserPending | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const [liveRun, setLiveRun] = useState<AgentLiveRun | null>(null);
  const [modelCatalog, setModelCatalog] = useState<ModelCatalogItem[]>([]);
  const [agentSessions, setAgentSessions] = useState<SessionListItem[]>([]);
  const launchSubmittedRef = useRef(false);
  const streamRef = useRef<SseSubscription | null>(null);
  const liveStateRef = useRef<RunStreamState>(initialRunStreamState);

  useEffect(() => () => streamRef.current?.close(), []);
  useEffect(() => { let cancelled = false; studioAgentApi.listModels().then((models) => { if (!cancelled) setModelCatalog(models); }).catch(() => {}); return () => { cancelled = true; }; }, []);

  async function refreshSessions(workspaceId: string) {
    try { setAgentSessions(toSessionListItems(await studioAgentApi.listSessions(workspaceId))); } catch { /* offline */ }
  }

  async function ensureStudioSession(skillIds?: string[]) {
    if (studioSessionId) return studioSessionId;
    const session = await studioAgentApi.openSession({
      workspaceId: seedWorkflow.projectId || "local-canvas",
      projectId: seedWorkflow.projectId,
      modelId: currentModel,
      title: seedWorkflow.title || "画布会话",
      selectedSkillIds: skillIds,
    });
    setStudioSessionId(session.id);
    void refreshSessions(seedWorkflow.projectId);
    return session.id;
  }

  function startRunStream(runId: string, streamUrl: string) {
    streamRef.current?.close();
    liveStateRef.current = initialRunStreamState;
    setLiveRun({ runId, state: initialRunStreamState });
    setAgentBusy(true);
    streamRef.current = subscribeRunEvents({
      url: streamUrl.startsWith("/api/") ? `/api/backend${streamUrl}` : streamUrl,
      getToken: async () => {
        const token = getAccessToken();
        if (token) return token;
        try { await ensureSession(); } catch { /* 离线交给重连 */ }
        return getAccessToken();
      },
      refreshAuth: async () => { await ensureSession(); },
      onEvent: (event) => {
        const next = applyRunStreamEvent(liveStateRef.current, event);
        liveStateRef.current = next;
        setLiveRun({ runId, state: next, reconnectingAttempt: 0 });
        if (event.type === "workspace.ops.preview") {
          const preview = previewFromBackendWorkspaceOps(
            [{ previewId: String(event.payload.previewId ?? ""), summary: String(event.payload.summary ?? ""), ops: Array.isArray(event.payload.ops) ? event.payload.ops : [] }],
            textFromParts(next.parts),
          );
          if (preview) {
            setAgentPreview(preview);
            setBanner("创作 Agent 提议了 " + preview.operations.length + " 项变更，确认后生效。");
          }
        }
        if (event.type === "ask_user.requested") { handleWaitingUser(runId, next); return; }
        if (isTerminalRunEvent(event)) finishRun(runId, next);
      },
      onReconnecting: (attempt) => {
        setLiveRun((current) => current && current.runId === runId ? { ...current, reconnectingAttempt: attempt } : current);
        setBanner(attempt === 1 ? "连接中断，正在重连…" : `连接中断，第 ${attempt} 次重连…`);
      },
      onFailed: (error) => {
        const failed = { ...liveStateRef.current, phase: "done" as const, runStatus: "failed" as const, error: { code: error.code, message: error.message } };
        liveStateRef.current = failed;
        finishRun(runId, failed);
      },
    });
  }

  function finishRun(runId: string, state: RunStreamState) {
    streamRef.current?.close();
    streamRef.current = null;
    const text = textFromParts(state.parts);
    if (text || state.parts.length || state.error) {
      setAgentMessages((current) => [...current, {
        id: "run_" + runId,
        role: "assistant",
        text: text || "",
        parts: state.parts,
        error: state.error,
      }]);
    }
    setLiveRun(null);
    setAgentBusy(false);
    setBanner(state.error ? "Agent 执行失败，可展开详情或重试。" : state.runStatus === "cancelled" ? "Agent run 已取消。" : "创作 Agent 已回复。");
  }

  function handleWaitingUser(runId: string, state: RunStreamState) {
    streamRef.current?.close();
    streamRef.current = null;
    const text = textFromParts(state.parts);
    if (text || state.parts.length) {
      setAgentMessages((current) => [...current, { id: "run_" + runId, role: "assistant", text, parts: state.parts }]);
    }
    setLiveRun(null);
    setAgentBusy(false);
    setPendingAskUser(state.pendingAskUser);
  }

  async function handleAgentSubmit(
    text: string,
    attachments?: Array<{ kind: "asset" | "node"; assetId?: string; nodeId?: string }>,
    skillIds?: string[],
  ) {
    if (agentBusy || liveRun || pendingAskUser) {
      setBanner(pendingAskUser ? "请先完成问卷再发送。" : "上一轮仍在进行，请等待完成或停止生成后再发送。");
      return;
    }
    setAgentMessages((current) => [...current, { id: "agent_message_" + Date.now(), role: "user", text }]);
    setAgentBusy(true);
    setPendingAskUser(null);
    try {
      const sessionId = await ensureStudioSession(skillIds);
      const sent = await studioAgentApi.sendMessage(sessionId, {
        text,
        attachments,
        selectedSkillIds: skillIds,
        workspaceSnapshot: workspaceSnapshotPayload(workflow, selectedNodeId),
      });
      startRunStream(sent.run.id, sent.streamUrl);
      void refreshSessions(seedWorkflow.projectId || "local-canvas");
    } catch (error) {
      setAgentBusy(false);
      const message = error instanceof Error ? error.message : "创作 Agent 调用失败";
      setAgentMessages((current) => [...current, { id: "agent_message_" + Date.now() + "_err", role: "assistant", text: "", error: { code: "agent_unavailable", message } }]);
      setBanner("后端 Agent 调用失败，可重试。");
    }
  }

  function handleUseSkill(skillId: string, name: string) {
    void handleAgentSubmit(`使用技能「${name}」帮我开始创作`, undefined, skillId ? [skillId] : undefined);
  }

  function handleRetryLast() {
    let payload = "";
    setAgentMessages((current) => {
      const next = [...current];
      while (next.length && next[next.length - 1].role === "assistant" && next[next.length - 1].error) next.pop();
      if (next.length && next[next.length - 1].role === "user") payload = next.pop()?.text ?? "";
      return next;
    });
    if (payload) queueMicrotask(() => { void handleAgentSubmit(payload); });
  }

  async function handleCancelRun() {
    const runId = liveRun?.runId;
    if (!runId) return;
    try {
      await studioAgentApi.cancelRun(runId);
      streamRef.current?.close();
      streamRef.current = null;
      const cancelled = { ...liveStateRef.current, phase: "done" as const, runStatus: "cancelled" as const };
      liveStateRef.current = cancelled;
      finishRun(runId, cancelled);
    } catch (error) {
      setBanner("取消失败：" + (error instanceof Error ? error.message : "请稍后重试"));
    }
  }

  useEffect(() => {
    if (!initialSessionId || !initialPrompt || launchSubmittedRef.current) return;
    launchSubmittedRef.current = true;
    void handleAgentSubmit(initialPrompt);
  }, [initialPrompt, initialSessionId]);

  async function handleAskUserAnswer(answers: AskUserAnswerInput[]) {
    if (!pendingAskUser) return;
    setAgentMessages((current) => [...current, { id: "ask_ans_" + Date.now(), role: "user", text: askUserDisplayText(pendingAskUser.request, answers) }]);
    setAgentBusy(true);
    try {
      const answered = await studioAgentApi.answerAskUser(pendingAskUser.id, { answers });
      setPendingAskUser(null);
      startRunStream(answered.run.id, answered.streamUrl);
    } catch (error) {
      setAgentBusy(false);
      setBanner("ask-user 确认失败：" + (error instanceof Error ? error.message : "确认失败"));
    }
  }

  function resetPanel() {
    streamRef.current?.close();
    streamRef.current = null;
    setAgentMessages([]);
    setAgentPreview(null);
    setPendingAskUser(null);
    setLiveRun(null);
    setAgentBusy(false);
  }

  async function applySessionSnapshot(sessionId: string) {
    const snap = await loadSessionSnapshot(sessionId);
    setAgentMessages(snap.messages);
    setAgentPreview(snap.preview);
    setPendingAskUser(snap.pendingAskUser);
    setLiveRun(null);
    setAgentBusy(false);
    const open = snap.openRun;
    if (!open) return;
    if (open.status === "waiting_user") {
      if (!snap.pendingAskUser) setBanner("会话仍在等待回答，请完成问卷。");
      return;
    }
    if (open.status === "running" || open.status === "queued") {
      startRunStream(open.id, `/api/v1/studio/agent/runs/${open.id}/events`);
      setBanner("已恢复进行中的生成…");
    }
  }

  function handleSwitchModel(modelId: string) {
    setCurrentModel(modelId);
    if (studioSessionId) { setStudioSessionId(null); resetPanel(); }
  }

  async function handleNewSession() {
    const previousSessionId = studioSessionId;
    setStudioSessionId(null);
    resetPanel();
    if (!previousSessionId) return;
    try {
      await studioAgentApi.archiveSession(previousSessionId);
      void refreshSessions(seedWorkflow.projectId || "local-canvas");
    } catch (error) {
      setBanner("归档旧对话失败：" + (error instanceof Error ? error.message : "历史可能不完整"));
    }
  }

  async function handleSelectSession(sessionId: string) {
    if (!sessionId || sessionId === studioSessionId) return;
    if (agentBusy || liveRun) { setBanner("生成中无法切换会话，请先停止或等待完成。"); return; }
    streamRef.current?.close();
    streamRef.current = null;
    setStudioSessionId(sessionId);
    setLiveRun(null);
    setAgentBusy(true);
    try { await applySessionSnapshot(sessionId); }
    catch (error) { setAgentBusy(false); setBanner("切换会话失败：" + (error instanceof Error ? error.message : "请重试")); }
  }

  async function handleArchiveSession(sessionId: string) {
    if (!sessionId) return;
    if (sessionId === studioSessionId && (agentBusy || liveRun)) { setBanner("当前会话生成中，请先停止再归档。"); return; }
    try {
      await studioAgentApi.archiveSession(sessionId);
      if (sessionId === studioSessionId) { setStudioSessionId(null); resetPanel(); }
      void refreshSessions(seedWorkflow.projectId || "local-canvas");
      setBanner("已归档对话。");
    } catch (error) {
      setBanner("归档失败：" + (error instanceof Error ? error.message : "请重试"));
    }
  }

  async function handleRenameSession(title: string) {
    if (!studioSessionId) return;
    const next = title.trim();
    if (!next) return;
    try {
      const session = await studioAgentApi.renameSession(studioSessionId, next);
      setAgentSessions((current) =>
        current.map((item) => (item.id === session.id ? { ...item, title: session.title, updatedAt: session.updatedAt } : item)),
      );
    } catch (error) {
      setBanner("重命名失败：" + (error instanceof Error ? error.message : "请重试"));
    }
  }

  useEffect(() => {
    let cancelled = false;
    const workspaceId = seedWorkflow.projectId || "local-canvas";
    void (async () => {
      try {
        const sessions = await studioAgentApi.listSessions(workspaceId);
        if (cancelled) return;
        setAgentSessions(toSessionListItems(sessions));
        const target = pickActiveSessionId(sessions, initialSessionId);
        if (!target) return;
        setStudioSessionId(target);
        await applySessionSnapshot(target);
      } catch { /* offline */ }
    })();
    return () => { cancelled = true; };
  }, []);

  return {
    agentMessages, setAgentMessages, studioSessionId, setStudioSessionId, pendingAskUser, setPendingAskUser,
    agentBusy, liveRun, modelCatalog, currentModel, agentSessions, handleSwitchModel, handleAgentSubmit,
    handleUseSkill, handleAskUserAnswer, handleNewSession, handleSelectSession, handleArchiveSession,
    handleRenameSession, handleRetryLast, handleCancelRun,
  };
}

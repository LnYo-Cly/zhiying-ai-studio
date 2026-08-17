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
import { operationsFromGenerationIntents, previewFromBackendWorkspaceOps, type AgentMessage, type AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import { textFromParts, type AgentLiveRun } from "@/components/agent/agent-panel-types";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";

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

/** 问卷 optionId → 题面 label（兜底返回 optionId 本身）。 */
function optionLabel(request: AskUserPending["request"], optionId?: string): string {
  if (!optionId) return "";
  const pools = request.questions?.length ? request.questions : [{ options: request.options }];
  for (const question of pools) {
    const hit = question.options?.find((option) => option.id === optionId);
    if (hit) return hit.label;
  }
  return optionId;
}

/** 历史 assistant 消息 → 面板消息（含 parts 派生与画布/生成提议映射）。ask_user 题面由问卷权威渲染，不作气泡复读。 */
export function messagesFromHistory(messages: Awaited<ReturnType<typeof studioAgentApi.listMessages>>): AgentMessage[] {
  return messages.filter((message) => message.role !== "ask_user").map((message) => {
    const content = (message.content ?? {}) as Record<string, unknown>;
    const parts = Array.isArray(content.parts) ? (content.parts as AgentMessage["parts"]) : undefined;
    const text = String(content.text || "") || textFromParts(parts);
    return { id: message.id, role: message.role === "assistant" ? "assistant" : "user", text, parts: message.role === "assistant" ? parts : undefined, tokenInput: message.tokenInput ?? null } as AgentMessage;
  });
}

/** assistant content 中的画布/生成提议 → 预览卡（历史恢复与 SSE 事件共用映射）。 */
export function previewFromAssistantContent(content: Record<string, unknown>, text: string): AgentOperationPreview | null {
  const canvasPreview = previewFromBackendWorkspaceOps((content.workspaceOpsPreviews ?? []) as never, text);
  const generationOps = operationsFromGenerationIntents((content.generationIntents ?? []) as never);
  const operations = [...(canvasPreview?.operations ?? []), ...generationOps];
  if (!operations.length) return null;
  return { id: canvasPreview?.id || "be_preview_" + Date.now(), text, operations, status: "pending", createdAt: new Date().toISOString() };
}

export function useAgentSession({ initialPrompt, initialSessionId, seedWorkflow, workflow, selectedNodeId, currentModel, setCurrentModel, setAgentPreview, setBanner }: Args) {
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [studioSessionId, setStudioSessionId] = useState<string | null>(initialSessionId);
  const [pendingAskUser, setPendingAskUser] = useState<AskUserPending | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const [liveRun, setLiveRun] = useState<AgentLiveRun | null>(null);
  const [modelCatalog, setModelCatalog] = useState<ModelCatalogItem[]>([]);
  const [agentSessions, setAgentSessions] = useState<Array<{ id: string; title: string; updatedAt: string; lastMessageAt?: string | null }>>([]);
  const launchSubmittedRef = useRef(false);
  const streamRef = useRef<SseSubscription | null>(null);
  const liveStateRef = useRef<RunStreamState>(initialRunStreamState);

  useEffect(() => () => streamRef.current?.close(), []);

  useEffect(() => { let cancelled = false; studioAgentApi.listModels().then((models) => { if (!cancelled) setModelCatalog(models); }).catch(() => {}); return () => { cancelled = true; }; }, []);
  async function refreshSessions(workspaceId: string) { try { setAgentSessions(await studioAgentApi.listSessions(workspaceId)); } catch { /* offline */ } }
  async function ensureStudioSession() { if (studioSessionId) return studioSessionId; const session = await studioAgentApi.openSession({ workspaceId: seedWorkflow.projectId || "local-canvas", projectId: seedWorkflow.projectId, modelId: currentModel, title: seedWorkflow.title || "画布会话" }); setStudioSessionId(session.id); void refreshSessions(seedWorkflow.projectId); return session.id; }

  function startRunStream(runId: string, streamUrl: string) {
    streamRef.current?.close();
    liveStateRef.current = initialRunStreamState;
    setLiveRun({ runId, state: initialRunStreamState });
    setAgentBusy(true);
    streamRef.current = subscribeRunEvents({
      // streamUrl 是后端相对路径（/api/v1/...），须经 Next 的 /api/backend 代理转发（与 REST api() 同源）。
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
          const preview = previewFromBackendWorkspaceOps([{ previewId: String(event.payload.previewId ?? ""), summary: String(event.payload.summary ?? ""), ops: Array.isArray(event.payload.ops) ? event.payload.ops : [] }], textFromParts(next.parts));
          if (preview) {
            setAgentPreview(preview);
            setBanner("创作 Agent 提议了 " + preview.operations.length + " 项变更，确认后生效。");
          }
        }
        if (event.type === "ask_user.requested") { handleWaitingUser(runId, next); return; }
        if (isTerminalRunEvent(event)) finishRun(runId, next);
      },
      onReconnecting: (attempt) => {
        setLiveRun((current) => current && current.runId === runId
          ? { ...current, reconnectingAttempt: attempt }
          : current);
        setBanner(attempt === 1 ? "连接中断，正在重连…" : `连接中断，第 ${attempt} 次重连…`);
      },
      onFailed: (error) => {
        const failed = {
          ...liveStateRef.current,
          phase: "done" as const,
          runStatus: "failed" as const,
          error: { code: error.code, message: error.message },
        };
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
        text: text || (state.error ? "" : ""),
        parts: state.parts,
        error: state.error,
      }]);
    }
    setLiveRun(null);
    setAgentBusy(false);
    setBanner(state.error ? "Agent 执行失败，可展开详情或重试。" : state.runStatus === "cancelled" ? "Agent run 已取消。" : "创作 Agent 已回复。");
  }

  /** ask_user 暂停（契约 §10.3）：流收线，已有 parts 定稿为消息，问卷 UI 接管。 */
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

  async function handleAgentSubmit(text: string, attachments?: Array<{ kind: "asset" | "node"; assetId?: string; nodeId?: string }>) {
    setAgentMessages((current) => [...current, { id: "agent_message_" + Date.now(), role: "user", text }]);
    setAgentBusy(true);
    setPendingAskUser(null);
    try {
      const sessionId = await ensureStudioSession();
      const sent = await studioAgentApi.sendMessage(sessionId, { text, attachments, workspaceSnapshot: { title: workflow.title, prompt: workflow.prompt, nodeCount: workflow.nodes.length, edgeCount: workflow.edges.length, selectedNodeId, nodes: workflow.nodes.slice(0, 30).map((node) => ({ id: node.id, kind: node.kind, title: node.title, status: node.status })) } });
      startRunStream(sent.run.id, sent.streamUrl);
    } catch (error) {
      setAgentBusy(false);
      const message = error instanceof Error ? error.message : "创作 Agent 调用失败";
      setAgentMessages((current) => [...current, {
        id: "agent_message_" + Date.now() + "_err",
        role: "assistant",
        text: "",
        error: { code: "agent_unavailable", message },
      }]);
      setBanner("后端 Agent 调用失败，可重试。");
    }
  }

  /** 重试最后一次失败：去掉错误 assistant + 原 user 气泡后，重新发送。 */
  function handleRetryLast() {
    let payload = "";
    setAgentMessages((current) => {
      const next = [...current];
      while (next.length && next[next.length - 1].role === "assistant" && next[next.length - 1].error) next.pop();
      if (next.length && next[next.length - 1].role === "user") {
        payload = next.pop()?.text ?? "";
      }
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
      const cancelled = {
        ...liveStateRef.current,
        phase: "done" as const,
        runStatus: "cancelled" as const,
      };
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
  }, [handleAgentSubmit, initialPrompt, initialSessionId]);

  async function handleAskUserAnswer(answers: AskUserAnswerInput[]) {
    if (!pendingAskUser) return;
    const display = answers
      .map((answer) => [
        ...(answer.optionIds ?? []).map((optionId) => optionLabel(pendingAskUser.request, optionId)),
        answer.freeText ?? "",
      ].filter(Boolean).join("、"))
      .filter(Boolean)
      .join("；") || "已回答";
    setAgentMessages((current) => [...current, { id: "ask_ans_" + Date.now(), role: "user", text: display }]);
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

  function handleSwitchModel(modelId: string) {
    setCurrentModel(modelId);
    if (studioSessionId) {
      setStudioSessionId(null);
      setAgentMessages([]);
      setAgentPreview(null);
    }
  }

  /** 「新建对话」：只重置面板 + 归档当前会话进历史；新会话延迟到下一条消息懒建（避免空会话堆积）。 */
  async function handleNewSession() {
    streamRef.current?.close();
    streamRef.current = null;
    const previousSessionId = studioSessionId;
    setStudioSessionId(null);
    setAgentMessages([]);
    setAgentPreview(null);
    setPendingAskUser(null);
    setLiveRun(null);
    if (!previousSessionId) return; // 空面板上重复点击：零副作用
    try {
      await studioAgentApi.archiveSession(previousSessionId);
      void refreshSessions(seedWorkflow.projectId || "local-canvas");
    } catch (error) {
      setBanner("归档旧对话失败：" + (error instanceof Error ? error.message : "历史可能不完整"));
    }
  }

  // 刷新恢复：按工作区取最近会话，拉历史消息与最后的画布提议（此前刷新即空态，丢失对话上下文）。
  useEffect(() => {
    let cancelled = false;
    const workspaceId = seedWorkflow.projectId || "local-canvas";
    void studioAgentApi.listSessions(workspaceId).then(async (sessions) => {
      if (cancelled || !sessions.length) return;
      const target = initialSessionId && sessions.some((session) => session.id === initialSessionId) ? initialSessionId : sessions[0].id;
      setStudioSessionId(target);
      const remote = await studioAgentApi.listMessages(target);
      if (cancelled) return;
      setAgentMessages(messagesFromHistory(remote));
      const last = [...remote].reverse().find((message) => message.role === "assistant");
      if (last) {
        const content = (last.content ?? {}) as Record<string, unknown>;
        setAgentPreview(previewFromAssistantContent(content, String(content.text || "")));
      }
    }).catch(() => undefined);
    return () => { cancelled = true; };
    // 挂载恢复一次；seedWorkflow/initialSessionId 只作初值
  }, []);

  return { agentMessages, setAgentMessages, studioSessionId, setStudioSessionId, pendingAskUser, setPendingAskUser, agentBusy, liveRun, modelCatalog, currentModel, agentSessions, handleSwitchModel, handleAgentSubmit, handleAskUserAnswer, handleNewSession, handleRetryLast, handleCancelRun };
}

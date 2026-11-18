"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import type { AgentPendingAsync, AskUserAnswerInput, AskUserPending } from "@/lib/zhiying/studio-agent/client";
import { initialRunStreamState, type AgentBatchHint, type RunStreamState } from "@/lib/zhiying/studio-agent/run-stream-reducer";
import type { SseSubscription } from "@/lib/zhiying/studio-agent/sse-client";
import type { AgentPermissionMode, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AgentLiveRun } from "@/components/agent/agent-panel-types";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import {
  applySessionModel, askUserDisplayText, loadSessionSnapshot, mergeSessionSkill, pickActiveSessionId, skillIdsOf,
  skillsFromSessionList, toSessionListItems, workspaceSnapshotPayload, DEFAULT_AGENT_PERMISSION_MODE,
  permissionModeFromSessionList, type SessionListItem, type SessionSkill,
} from "./agent-session-history";
import { createRunStreamController } from "./agent-run-stream";
import { useAgentSessionActions } from "./use-agent-session-actions";
import { usePendingAsyncPoll } from "./agent-async-poll";
import { agentSkillPrompt } from "./canvas-agent-to-script";
import { openingSendContext } from "@/lib/zhiying/opening-plan-prompt";

export { messagesFromHistory, loadSessionSnapshot } from "./agent-session-history";

type Args = {
  initialPrompt: string;
  initialSessionId: string | null;
  seedWorkflow: WorkflowDocument;
  workflow: WorkflowDocument;
  worldbook: WorldbookDocument;
  selectedNodeId: WorkflowNodeId | null;
  currentModel: string;
  setCurrentModel: Dispatch<SetStateAction<string>>;
  setAgentPreview: Dispatch<SetStateAction<AgentOperationPreview | null>>;
  setBanner: (value: string) => void;
  previewBusy: boolean;
};

export function useAgentSession({ initialPrompt, initialSessionId, seedWorkflow, workflow, worldbook, selectedNodeId, currentModel, setCurrentModel, setAgentPreview, setBanner, previewBusy }: Args) {
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [studioSessionId, setStudioSessionId] = useState<string | null>(initialSessionId);
  const [pendingAskUser, setPendingAskUser] = useState<AskUserPending | null>(null);
  const [pendingAsync, setPendingAsync] = useState<AgentPendingAsync | null>(null);
  const [batchHint, setBatchHint] = useState<AgentBatchHint | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const [liveRun, setLiveRun] = useState<AgentLiveRun | null>(null);
  const [modelCatalog, setModelCatalog] = useState<ModelCatalogItem[]>([]);
  const [agentSessions, setAgentSessions] = useState<SessionListItem[]>([]);
  const [sessionSkills, setSessionSkills] = useState<SessionSkill[]>([]);
  // 会话级权限模式：默认请求审批；随会话持久化，切会话回灌，不跨会话继承授权。
  const [permissionMode, setPermissionMode] = useState<AgentPermissionMode>(DEFAULT_AGENT_PERMISSION_MODE);
  const launchSubmittedRef = useRef(false);
  const streamRef = useRef<SseSubscription | null>(null);
  const liveStateRef = useRef<RunStreamState>(initialRunStreamState);
  const { startRunStream, finishRun } = createRunStreamController({
    streamRef, liveStateRef, setLiveRun, setAgentBusy, setAgentMessages, setAgentPreview, setPendingAskUser, setPendingAsync, setBanner, setBatchHint,
  });

  useEffect(() => () => streamRef.current?.close(), []);
  useEffect(() => { let cancelled = false; studioAgentApi.listModels("chat").then((models) => { if (!cancelled) setModelCatalog(models); }).catch(() => {}); return () => { cancelled = true; }; }, []);

  const { refreshSessions, ensureStudioSession, handleNewSession, handleSelectSession, handleArchiveSession, handleRestoreSession, handleRenameSession } = useAgentSessionActions({
    projectId: seedWorkflow.projectId, projectTitle: seedWorkflow.title, currentModel, permissionMode,
    agentBusy, liveRun, previewBusy, pendingAskUser, pendingAsync, studioSessionId, setStudioSessionId,
    setLiveRun, setAgentBusy, agentSessions, setAgentSessions, setSessionSkills, setPermissionMode, setCurrentModel,
    streamRef, resetPanel, applySessionSnapshot, setBanner,
  });

  async function handleAgentSubmit(
    text: string,
    attachments?: Array<{ kind: "asset" | "node"; assetId?: string; nodeId?: string }>,
    skillIds?: string[],
  ): Promise<boolean> {
    if (agentBusy || liveRun || pendingAskUser || pendingAsync) {
      setBanner(pendingAskUser ? "请先完成问卷再发送。"
        : pendingAsync ? "生成任务仍在进行，完成后 Agent 会自动继续。"
        : "上一轮仍在进行，请等待完成或停止生成后再发送。");
      return false;
    }
    const boundSkillIds = skillIds ?? skillIdsOf(sessionSkills);
    setAgentMessages((current) => [...current, { id: "agent_message_" + Date.now(), role: "user", text }]);
    setAgentBusy(true);
    setPendingAskUser(null);
    try {
      const sessionId = await ensureStudioSession(boundSkillIds.length ? boundSkillIds : undefined);
      const send = openingSendContext(workflow, seedWorkflow.title, text,
        workspaceSnapshotPayload(workflow, selectedNodeId, worldbook));
      const sent = await studioAgentApi.sendMessage(sessionId, {
        // label 是本地 chip 展示名；契约 §2.4 只上 kind/id。
        text: send.text, attachments: attachments?.map(({ kind, assetId, nodeId }) => ({ kind, assetId, nodeId })),
        selectedSkillIds: boundSkillIds.length ? boundSkillIds : undefined,
        workspaceSnapshot: send.snapshot,
        permissionMode,
      });
      startRunStream(sent.run.id, sent.streamUrl);
      void refreshSessions(seedWorkflow.projectId || "local-canvas");
      return true;
    } catch (error) {
      setAgentBusy(false);
      const message = error instanceof Error ? error.message : "创作 Agent 调用失败";
      setAgentMessages((current) => [...current, { id: "agent_message_" + Date.now() + "_err", role: "assistant", text: "", error: { code: "agent_unavailable", message } }]);
      setBanner("后端 Agent 调用失败，可重试。");
      return false;
    }
  }

  function handleUseSkill(skillId: string, name: string) {
    const next = mergeSessionSkill(sessionSkills, skillId, name);
    setSessionSkills(next);
    void handleAgentSubmit(agentSkillPrompt(skillId, name), undefined, skillIdsOf(next));
  }

  /** 技能库/斜杠选择：只绑定会话 chips，发送时 skillIdsOf(sessionSkills) 随请求上行。 */
  function handleSelectSkill(skillId: string, name: string) { setSessionSkills((current) => mergeSessionSkill(current, skillId, name)); }
  function handleRemoveSkill(skillId: string) {
    setSessionSkills((current) => current.filter((skill) => skill.id !== skillId));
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
    const runId = liveRun?.runId ?? pendingAsync?.runId;
    if (!runId) return;
    try {
      await studioAgentApi.cancelRun(runId);
      streamRef.current?.close();
      streamRef.current = null;
      setPendingAsync(null);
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
    setPendingAskUser(null); setPendingAsync(null); setBatchHint(null);
    setLiveRun(null);
    setAgentBusy(false);
  }

  async function applySessionSnapshot(sessionId: string) {
    const snap = await loadSessionSnapshot(sessionId, window.localStorage);
    setAgentMessages(snap.messages);
    setAgentPreview(snap.preview);
    setPendingAskUser(snap.pendingAskUser);
    setPendingAsync(snap.pendingAsync);
    setBatchHint(null); setLiveRun(null);
    setAgentBusy(false);
    const open = snap.openRun;
    if (!open) return;
    if (open.status === "waiting_user") {
      if (!snap.pendingAskUser) setBanner("会话仍在等待回答，请完成问卷。");
      return;
    }
    if (open.status === "waiting_approval") {
      // 审批卡的 wait 已由 loadSessionSnapshot 的 listPendingApprovals 落到 preview；
      // 该 run 的 SSE 早已收线，不订阅，只提示。
      setBanner(snap.preview ? "会话有待审批的提议，批准或拒绝后继续。" : "会话仍在等待审批。");
      return;
    }
    if (open.status === "waiting_async") {
      // durable ASYNC wait：生成 poller 唤醒后同一条 execution 在 resume_async run 上续跑；
      // pendingAsync 轮询 effect 负责发现续跑 run 并重挂 SSE。
      setBanner("生成任务进行中，完成后 Agent 自动继续。");
      return;
    }
    if (open.status === "running" || open.status === "queued") {
      startRunStream(open.id, `/api/v1/studio/agent/runs/${open.id}/events`);
      setBanner("已恢复进行中的生成…");
    }
  }

  function handleSwitchModel(modelId: string) {
    if (agentBusy || liveRun || pendingAskUser || pendingAsync || previewBusy) {
      setBanner("请先完成或停止当前运行，再切换模型。"); return;
    }
    setCurrentModel(modelId);
    if (studioSessionId) { setStudioSessionId(null); resetPanel(); setSessionSkills([]); setPermissionMode(DEFAULT_AGENT_PERMISSION_MODE); }
  }

  usePendingAsyncPoll({
    pendingAsync, studioSessionId, setPendingAsync, setAgentMessages, setBanner, startRunStream,
  });

  useEffect(() => {
    let cancelled = false;
    const workspaceId = seedWorkflow.projectId || "local-canvas";
    void (async () => {
      try {
        const raw = await studioAgentApi.listSessions(workspaceId);
        if (cancelled) return;
        const sessions = toSessionListItems(raw);
        setAgentSessions(sessions);
        const target = pickActiveSessionId(raw, initialSessionId);
        if (!target) return;
        setStudioSessionId(target);
        setSessionSkills(skillsFromSessionList(target, sessions));
        setPermissionMode(permissionModeFromSessionList(target, sessions));
        applySessionModel(target, sessions, setCurrentModel);
        await applySessionSnapshot(target);
      } catch { /* offline */ }
    })();
    return () => { cancelled = true; };
  }, []);

  return {
    agentMessages, setAgentMessages, studioSessionId, setStudioSessionId, pendingAskUser, setPendingAskUser,
    pendingAsync, batchHint,
    agentBusy, liveRun, modelCatalog, currentModel, agentSessions, sessionSkills, handleSwitchModel, handleAgentSubmit,
    handleUseSkill, handleSelectSkill, handleRemoveSkill, handleAskUserAnswer, handleNewSession, handleSelectSession, handleArchiveSession, handleRestoreSession,
    handleRenameSession, handleRetryLast, handleCancelRun, startRunStream, ensureStudioSession,
    permissionMode, setPermissionMode,
  };
}

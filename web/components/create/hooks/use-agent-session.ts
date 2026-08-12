"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import type { AskUserPending } from "@/lib/zhiying/studio-agent/client";
import type { AgentAssistantContent, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { createAgentPreview, operationsFromGenerationIntents, previewFromBackendWorkspaceOps, type AgentMessage, type AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";

type Args = {
  initialPrompt: string;
  initialSessionId: string | null;
  seedWorkflow: WorkflowDocument;
  workflow: WorkflowDocument;
  selectedNodeId: WorkflowNodeId | null;
  agentTargetTitle: string | null;
  currentModel: string;
  setCurrentModel: Dispatch<SetStateAction<string>>;
  setAgentPreview: Dispatch<SetStateAction<AgentOperationPreview | null>>;
  setBanner: (value: string) => void;
};

export function useAgentSession({ initialPrompt, initialSessionId, seedWorkflow, workflow, selectedNodeId, agentTargetTitle, currentModel, setCurrentModel, setAgentPreview, setBanner }: Args) {
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [studioSessionId, setStudioSessionId] = useState<string | null>(initialSessionId);
  const [pendingAskUser, setPendingAskUser] = useState<AskUserPending | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const [modelCatalog, setModelCatalog] = useState<ModelCatalogItem[]>([]);
  const [agentSessions, setAgentSessions] = useState<Array<{ id: string; title: string; updatedAt: string; lastMessageAt?: string | null }>>([]);
  const launchSubmittedRef = useRef(false);

  useEffect(() => { let cancelled = false; studioAgentApi.listModels().then((models) => { if (!cancelled) setModelCatalog(models); }).catch(() => {}); return () => { cancelled = true; }; }, []);
  async function refreshSessions(workspaceId: string) { try { setAgentSessions(await studioAgentApi.listSessions(workspaceId)); } catch { /* offline */ } }
  async function ensureStudioSession() { if (studioSessionId) return studioSessionId; const session = await studioAgentApi.openSession({ workspaceId: seedWorkflow.projectId || "local-canvas", projectId: seedWorkflow.projectId, modelId: currentModel, title: seedWorkflow.title || "画布会话" }); setStudioSessionId(session.id); void refreshSessions(seedWorkflow.projectId); return session.id; }
  async function handleSwitchModel(modelId: string) {
    setCurrentModel(modelId);
    if (studioSessionId) {
      setStudioSessionId(null);
      setAgentMessages([]);
      setAgentPreview(null);
    }
  }

  async function ingestAssistantReply(messages: Awaited<ReturnType<typeof studioAgentApi.listMessages>>, fallback: { text: string; banner: string }) {
    const last = [...messages].reverse().find((message) => message.role === "assistant");
    const content = (last?.content || {}) as AgentAssistantContent;
    const replyText = String(content.text || fallback.text);
    const previews = content.workspaceOpsPreviews ?? [];
    const generationOps = operationsFromGenerationIntents(content.generationIntents ?? []);
    const canvasPreview = previewFromBackendWorkspaceOps(previews, replyText);
    const operations = [...(canvasPreview?.operations ?? []), ...generationOps];
    if (operations.length) setAgentPreview({ id: canvasPreview?.id || "be_preview_" + Date.now(), text: replyText, operations, status: "pending", createdAt: new Date().toISOString() });
    const notes: string[] = [];
    if (previews.length) { const summaries = previews.map((item) => item.summary || item.previewId).filter(Boolean).join("；"); notes.push(canvasPreview ? "[画布提议 x" + canvasPreview.operations.length + "] " + summaries + "（确认后可应用）" : "[画布提议 x" + previews.length + "] " + summaries + "（暂无可自动应用的操作）"); }
    if (generationOps.length) notes.push("[待确认生成 x" + generationOps.length + "] " + generationOps.map((item) => item.summary).join("；") + "（确认后才会计费）");
    setAgentMessages((current) => [...current, { id: last?.id || "agent_message_" + Date.now(), role: "assistant", text: notes.length ? replyText + "\n\n" + notes.join("\n") : replyText }]);
    setBanner(operations.length ? "创作 Agent 提议了 " + operations.length + " 项变更，确认后生效。" : fallback.banner);
  }

  async function absorbPendingAskUser(sessionId: string) {
    const pending = await studioAgentApi.listPendingAskUser(sessionId);
    const ask = pending[0] ?? null;
    setPendingAskUser(ask);
    setAgentMessages((current) => [...current, { id: "ask_" + Date.now(), role: "assistant", text: "需要确认：" + (ask?.request?.question || "需要你确认后继续。") }]);
    setBanner("Agent 等待你的确认（ask-user）。");
  }

  async function handleAgentSubmit(text: string) {
    setAgentMessages((current) => [...current, { id: "agent_message_" + Date.now(), role: "user", text }]);
    setAgentBusy(true); setPendingAskUser(null);
    const localPreview = createAgentPreview(text, { selectedNodeId, selectedNodeTitle: agentTargetTitle, explicitOnly: true });
    if (localPreview) { setAgentPreview(localPreview); setAgentMessages((current) => [...current, { id: localPreview.id + "_message", role: "assistant", text: "我先整理成一组可回看的画布操作，应用前不会修改工作流。" }]); setBanner("先预览本地画布操作。"); setAgentBusy(false); return; }
    try {
      const sessionId = await ensureStudioSession();
      const sent = await studioAgentApi.sendMessage(sessionId, { text, workspaceSnapshot: { title: workflow.title, prompt: workflow.prompt, nodeCount: workflow.nodes.length, edgeCount: workflow.edges.length, selectedNodeId, nodes: workflow.nodes.slice(0, 30).map((node) => ({ id: node.id, kind: node.kind, title: node.title, status: node.status })) } });
      if (sent.run.status === "waiting_user") await absorbPendingAskUser(sessionId); else await ingestAssistantReply(await studioAgentApi.listMessages(sessionId), { text: "（无回复）", banner: sent.run.status === "succeeded" ? "创作 Agent 已回复。" : "Agent run: " + sent.run.status });
    } catch (error) {
      const message = error instanceof Error ? error.message : "创作 Agent 调用失败";
      const fallback = createAgentPreview(text, { selectedNodeId, selectedNodeTitle: agentTargetTitle });
      if (fallback) setAgentPreview(fallback);
      setAgentMessages((current) => [...current, { id: "agent_message_" + Date.now() + "_err", role: "assistant", text: "后端 Agent 暂不可用：" + message + "。" + (fallback ? "已改用本地画布操作，确认后可应用。" : "仍可使用本地画布指令。") }]);
      setBanner(fallback ? "后端 Agent 调用失败，已回退本地画布操作。" : "后端 Agent 调用失败，已回退本地能力。");
    } finally { setAgentBusy(false); }
  }

  useEffect(() => {
    if (!initialSessionId || !initialPrompt || launchSubmittedRef.current) return;
    launchSubmittedRef.current = true;
    void handleAgentSubmit(initialPrompt);
  }, [handleAgentSubmit, initialPrompt, initialSessionId]);

  async function handleAskUserAnswer(optionId?: string, freeText?: string) {
    if (!pendingAskUser || !studioSessionId) return;
    setAgentBusy(true);
    try {
      const answered = await studioAgentApi.answerAskUser(pendingAskUser.id, { optionId, freeText });
      setPendingAskUser(null);
      setAgentMessages((current) => [...current, { id: "ask_ans_" + Date.now(), role: "user", text: freeText || optionId || "已确认" }]);
      if (answered.run.status === "waiting_user") await absorbPendingAskUser(studioSessionId); else await ingestAssistantReply(await studioAgentApi.listMessages(studioSessionId), { text: "已收到确认。", banner: answered.run.status === "succeeded" ? "已确认并继续。" : "Ask-user resume: " + answered.run.status });
    } catch (error) { setBanner("ask-user 确认失败：" + (error instanceof Error ? error.message : "确认失败")); } finally { setAgentBusy(false); }
  }

  function clearAgentConversation() { setAgentMessages([]); setAgentPreview(null); setPendingAskUser(null); setBanner("已清空 Agent 对话。"); }
  return { agentMessages, setAgentMessages, studioSessionId, setStudioSessionId, pendingAskUser, setPendingAskUser, agentBusy, modelCatalog, currentModel, agentSessions, handleSwitchModel, handleAgentSubmit, handleAskUserAnswer, clearAgentConversation };
}

// 会话列表增删改恢复与切会话动作：从 use-agent-session 抽出以控制单文件规模。
// 这里不持有状态，只消费主 hook 的状态与 setter；resetPanel / applySessionSnapshot 由主 hook 传入。

import type { Dispatch, SetStateAction } from "react";
import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import type { AgentPendingAsync, AskUserPending } from "@/lib/zhiying/studio-agent/client";
import type { SseSubscription } from "@/lib/zhiying/studio-agent/sse-client";
import type { AgentPermissionMode } from "@/lib/zhiying/studio-agent/types";
import type { AgentLiveRun } from "@/components/agent/agent-panel-types";
import {
  applySessionModel, DEFAULT_AGENT_PERMISSION_MODE, permissionModeFromSessionList, skillsFromSessionList,
  toSessionListItems, type SessionListItem, type SessionSkill,
} from "./agent-session-history";

type Args = {
  projectId: string;
  projectTitle: string;
  currentModel: string;
  permissionMode: AgentPermissionMode;
  agentBusy: boolean;
  liveRun: AgentLiveRun | null;
  previewBusy: boolean;
  pendingAskUser: AskUserPending | null;
  pendingAsync: AgentPendingAsync | null;
  studioSessionId: string | null;
  setStudioSessionId: Dispatch<SetStateAction<string | null>>;
  setLiveRun: Dispatch<SetStateAction<AgentLiveRun | null>>;
  setAgentBusy: Dispatch<SetStateAction<boolean>>;
  agentSessions: SessionListItem[];
  setAgentSessions: Dispatch<SetStateAction<SessionListItem[]>>;
  setSessionSkills: Dispatch<SetStateAction<SessionSkill[]>>;
  setPermissionMode: Dispatch<SetStateAction<AgentPermissionMode>>;
  setCurrentModel: Dispatch<SetStateAction<string>>;
  streamRef: { current: SseSubscription | null };
  resetPanel: () => void;
  applySessionSnapshot: (sessionId: string) => Promise<void>;
  setBanner: (value: string) => void;
};

export function useAgentSessionActions({
  projectId, projectTitle, currentModel, permissionMode, agentBusy, liveRun, previewBusy, pendingAskUser, pendingAsync,
  studioSessionId, setStudioSessionId, setLiveRun, setAgentBusy, agentSessions, setAgentSessions, setSessionSkills,
  setPermissionMode, setCurrentModel, streamRef, resetPanel, applySessionSnapshot, setBanner,
}: Args) {
  async function refreshSessions(workspaceId: string) {
    try { setAgentSessions(toSessionListItems(await studioAgentApi.listSessions(workspaceId))); } catch { /* offline */ }
  }

  async function ensureStudioSession(skillIds?: string[]) {
    if (studioSessionId) return studioSessionId;
    const session = await studioAgentApi.openSession({
      workspaceId: projectId || "local-canvas",
      projectId,
      modelId: currentModel,
      title: projectTitle || "画布会话",
      selectedSkillIds: skillIds,
      permissionMode,
    });
    setStudioSessionId(session.id);
    void refreshSessions(projectId);
    return session.id;
  }

  async function handleNewSession() {
    if (agentBusy || liveRun || pendingAskUser || pendingAsync || previewBusy) {
      setBanner("请先完成或停止当前运行，再新建对话。"); return;
    }
    const previousSessionId = studioSessionId;
    setStudioSessionId(null);
    resetPanel();
    setSessionSkills([]);
    setPermissionMode(DEFAULT_AGENT_PERMISSION_MODE);
    if (!previousSessionId) return;
    try {
      await studioAgentApi.archiveSession(previousSessionId);
      void refreshSessions(projectId || "local-canvas");
    } catch (error) {
      setBanner("归档旧对话失败：" + (error instanceof Error ? error.message : "历史可能不完整"));
    }
  }

  async function handleSelectSession(sessionId: string) {
    if (!sessionId || sessionId === studioSessionId) return;
    if (agentBusy || liveRun || previewBusy) { setBanner("生成中无法切换会话，请先停止或等待完成。"); return; }
    streamRef.current?.close();
    streamRef.current = null;
    setStudioSessionId(sessionId);
    setLiveRun(null);
    setAgentBusy(true);
    setSessionSkills(skillsFromSessionList(sessionId, agentSessions));
    setPermissionMode(permissionModeFromSessionList(sessionId, agentSessions));
    applySessionModel(sessionId, agentSessions, setCurrentModel);
    try { await applySessionSnapshot(sessionId); }
    catch (error) { setAgentBusy(false); setBanner("切换会话失败：" + (error instanceof Error ? error.message : "请重试")); }
  }

  async function handleArchiveSession(sessionId: string) {
    if (!sessionId) return;
    if (sessionId === studioSessionId && (agentBusy || liveRun || previewBusy)) { setBanner("当前会话生成中，请先停止再归档。"); return; }
    try {
      await studioAgentApi.archiveSession(sessionId);
      if (sessionId === studioSessionId) { setStudioSessionId(null); resetPanel(); setSessionSkills([]); }
      void refreshSessions(projectId || "local-canvas");
      setBanner("已归档对话。");
    } catch (error) {
      setBanner("归档失败：" + (error instanceof Error ? error.message : "请重试"));
    }
  }

  async function handleRestoreSession(sessionId: string) {
    if (!sessionId) return;
    try {
      await studioAgentApi.restoreSession(sessionId);
      setAgentSessions((current) => current.map((item) => (item.id === sessionId ? { ...item, status: "active" } : item)));
      setBanner("已恢复对话。");
    } catch (error) {
      setBanner("恢复失败：" + (error instanceof Error ? error.message : "请重试"));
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

  return { refreshSessions, ensureStudioSession, handleNewSession, handleSelectSession, handleArchiveSession, handleRestoreSession, handleRenameSession };
}

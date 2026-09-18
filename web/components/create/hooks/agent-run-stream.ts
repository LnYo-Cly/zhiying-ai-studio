// Run SSE 订阅与终态收口：从 use-agent-session 抽出以控行数。

import { getAccessToken, ensureSession } from "@/lib/auth/auth-client";
import { applyRunStreamEvent, initialRunStreamState, isTerminalRunEvent, type RunStreamState } from "@/lib/zhiying/studio-agent/run-stream-reducer";
import { subscribeRunEvents, type SseSubscription } from "@/lib/zhiying/studio-agent/sse-client";
import { mergeGenerationIntentsIntoPreview, previewFromBackendWorkspaceOps, type AgentMessage, type AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AgentGenerationIntent } from "@/lib/zhiying/studio-agent/types";
import { textFromParts, type AgentLiveRun } from "@/components/agent/agent-panel-types";
import type { AskUserPending } from "@/lib/zhiying/studio-agent/client";
import type { MutableRefObject } from "react";

type StreamDeps = {
  streamRef: MutableRefObject<SseSubscription | null>;
  liveStateRef: MutableRefObject<RunStreamState>;
  setLiveRun: (value: AgentLiveRun | null | ((current: AgentLiveRun | null) => AgentLiveRun | null)) => void;
  setAgentBusy: (value: boolean) => void;
  setAgentMessages: (value: AgentMessage[] | ((current: AgentMessage[]) => AgentMessage[])) => void;
  setAgentPreview: (value: AgentOperationPreview | null | ((current: AgentOperationPreview | null) => AgentOperationPreview | null)) => void;
  setPendingAskUser: (value: AskUserPending | null) => void;
  setBanner: (value: string) => void;
};

export function createRunStreamController(deps: StreamDeps) {
  function finishRun(runId: string, state: RunStreamState) {
    deps.streamRef.current?.close();
    deps.streamRef.current = null;
    const text = textFromParts(state.parts);
    if (text || state.parts.length || state.error) {
      deps.setAgentMessages((current) => [...current, {
        id: "run_" + runId,
        role: "assistant",
        text: text || "",
        parts: state.parts,
        error: state.error,
      }]);
    }
    deps.setLiveRun(null);
    deps.setAgentBusy(false);
    deps.setBanner(state.error ? "Agent 执行失败，可展开详情或重试。" : state.runStatus === "cancelled" ? "Agent run 已取消。" : "创作 Agent 已回复。");
  }

  function handleWaitingUser(runId: string, state: RunStreamState) {
    deps.streamRef.current?.close();
    deps.streamRef.current = null;
    const text = textFromParts(state.parts);
    if (text || state.parts.length) {
      deps.setAgentMessages((current) => [...current, { id: "run_" + runId, role: "assistant", text, parts: state.parts }]);
    }
    deps.setLiveRun(null);
    deps.setAgentBusy(false);
    deps.setPendingAskUser(state.pendingAskUser);
  }

  function startRunStream(runId: string, streamUrl: string) {
    deps.streamRef.current?.close();
    deps.liveStateRef.current = initialRunStreamState;
    deps.setLiveRun({ runId, state: initialRunStreamState });
    deps.setAgentBusy(true);
    deps.streamRef.current = subscribeRunEvents({
      url: streamUrl.startsWith("/api/") ? `/api/backend${streamUrl}` : streamUrl,
      getToken: async () => {
        const token = getAccessToken();
        if (token) return token;
        try { await ensureSession(); } catch { /* 离线交给重连 */ }
        return getAccessToken();
      },
      refreshAuth: async () => { await ensureSession(); },
      onEvent: (event) => {
        const next = applyRunStreamEvent(deps.liveStateRef.current, event);
        deps.liveStateRef.current = next;
        deps.setLiveRun({ runId, state: next, reconnectingAttempt: 0 });
        if (event.type === "generation.intents") {
          const intents = Array.isArray(event.payload.intents) ? (event.payload.intents as AgentGenerationIntent[]) : [];
          deps.setAgentPreview((current) => mergeGenerationIntentsIntoPreview(current, intents, textFromParts(next.parts)));
          if (intents.length) deps.setBanner("创作 Agent 提议了生成任务，确认后下发。");
        }
        if (event.type === "workspace.ops.preview") {
          const preview = previewFromBackendWorkspaceOps(
            [{ previewId: String(event.payload.previewId ?? ""), summary: String(event.payload.summary ?? ""), ops: Array.isArray(event.payload.ops) ? event.payload.ops : [] }],
            textFromParts(next.parts),
          );
          if (preview) {
            deps.setAgentPreview(preview);
            deps.setBanner("创作 Agent 提议了 " + preview.operations.length + " 项变更，确认后生效。");
          }
        }
        if (event.type === "ask_user.requested") { handleWaitingUser(runId, next); return; }
        if (isTerminalRunEvent(event)) finishRun(runId, next);
      },
      onReconnecting: (attempt) => {
        deps.setLiveRun((current) => current && current.runId === runId ? { ...current, reconnectingAttempt: attempt } : current);
        deps.setBanner(attempt === 1 ? "连接中断，正在重连…" : `连接中断，第 ${attempt} 次重连…`);
      },
      onFailed: (error) => {
        const failed = { ...deps.liveStateRef.current, phase: "done" as const, runStatus: "failed" as const, error: { code: error.code, message: error.message } };
        deps.liveStateRef.current = failed;
        finishRun(runId, failed);
      },
    });
  }

  return { startRunStream, finishRun };
}

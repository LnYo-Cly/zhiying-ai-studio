// Run SSE 订阅与终态收口：从 use-agent-session 抽出以控行数。

import { getAccessToken, ensureSession } from "@/lib/auth/auth-client";
import { applyRunStreamEvent, initialRunStreamState, isTerminalRunEvent, type AgentBatchHint, type RunStreamState } from "@/lib/zhiying/studio-agent/run-stream-reducer";
import { subscribeRunEvents, type SseSubscription } from "@/lib/zhiying/studio-agent/sse-client";
import { previewFromApproval, type AgentMessage, type AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import { textFromParts, type AgentLiveRun } from "@/components/agent/agent-panel-types";
import type { AgentPendingAsync, AskUserPending } from "@/lib/zhiying/studio-agent/client";
import type { MutableRefObject } from "react";

type StreamDeps = {
  streamRef: MutableRefObject<SseSubscription | null>;
  liveStateRef: MutableRefObject<RunStreamState>;
  setLiveRun: (value: AgentLiveRun | null | ((current: AgentLiveRun | null) => AgentLiveRun | null)) => void;
  setAgentBusy: (value: boolean) => void;
  setAgentMessages: (value: AgentMessage[] | ((current: AgentMessage[]) => AgentMessage[])) => void;
  setAgentPreview: (value: AgentOperationPreview | null | ((current: AgentOperationPreview | null) => AgentOperationPreview | null)) => void;
  setPendingAskUser: (value: AskUserPending | null) => void;
  setPendingAsync: (value: AgentPendingAsync | null) => void;
  setBanner: (value: string) => void;
  /** Y7-PR3：batch.submitted / batch.completed 只做看板轮询启停与生命周期提示。 */
  setBatchHint?: (value: AgentBatchHint | null) => void;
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
        ...usageFields(state),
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
      deps.setAgentMessages((current) => [...current, { id: "run_" + runId, role: "assistant", text, parts: state.parts, ...usageFields(state) }]);
    }
    deps.setLiveRun(null);
    deps.setAgentBusy(false);
    deps.setPendingAskUser(state.pendingAskUser);
  }

  /**
   * approval.requested：run 挂起在 durable APPROVAL wait 上——收线、落已产出文本，
   * 并把 wait 映射成审批卡（wait 是唯一事实源，批准后后端续跑同一条 execution）。
   */
  function handleWaitingApproval(runId: string, state: RunStreamState) {
    deps.streamRef.current?.close();
    deps.streamRef.current = null;
    const text = textFromParts(state.parts);
    if (text || state.parts.length) {
      deps.setAgentMessages((current) => [...current, { id: "run_" + runId, role: "assistant", text, parts: state.parts, ...usageFields(state) }]);
    }
    deps.setLiveRun(null);
    deps.setAgentBusy(false);
    const approval = state.pendingApproval;
    if (approval) {
      deps.setAgentPreview(previewFromApproval(approval));
      deps.setBanner("创作 Agent 提议待审批，批准后生效。");
    }
  }

  /**
   * run.waiting_async（H4）：run 挂起在 durable ASYNC_OPERATION wait——生成任务在
   * 服务端继续跑，生成 poller 投递终态后同一条 execution 在 resume_async run 上续跑。
   * 收线、落已产出文本、挂「生成中」卡；use-agent-session 的 pendingAsync 轮询负责
   * 发现续跑 run 并重新订阅其 SSE。
   */
  function handleWaitingAsync(runId: string, state: RunStreamState) {
    deps.streamRef.current?.close();
    deps.streamRef.current = null;
    const text = textFromParts(state.parts);
    if (text || state.parts.length) {
      deps.setAgentMessages((current) => [...current, { id: "run_" + runId, role: "assistant", text, parts: state.parts, ...usageFields(state) }]);
    }
    deps.setLiveRun(null);
    deps.setAgentBusy(false);
    const pending = state.pendingAsync;
    if (pending?.waitId) {
      deps.setPendingAsync({ ...pending, runId });
      deps.setBanner("生成任务进行中，完成后 Agent 自动继续。");
    }
  }

  function startRunStream(runId: string, streamUrl: string) {
    deps.streamRef.current?.close();
    deps.liveStateRef.current = initialRunStreamState;
    deps.setLiveRun({ runId, state: initialRunStreamState });
    deps.setAgentBusy(true);
    deps.setPendingAsync(null);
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
        if (event.type === "batch.submitted" || event.type === "batch.completed") {
          if (next.batchHint) deps.setBatchHint?.(next.batchHint);
        }
        if (event.type === "approval.requested" || event.type === "run.waiting_approval") { handleWaitingApproval(runId, next); return; }
        if (event.type === "ask_user.requested" || event.type === "run.waiting_user") { handleWaitingUser(runId, next); return; }
        if (event.type === "run.waiting_async") { handleWaitingAsync(runId, next); return; }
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

/** assistant.message 的用量桶随终态消息落进面板；null = 渠道未上报。 */
function usageFields(state: RunStreamState) {
  return {
    tokenInput: state.tokenInput ?? null,
    tokenOutput: state.tokenOutput ?? null,
    cacheReadTokens: state.cacheReadTokens ?? null,
    cacheCreationTokens: state.cacheCreationTokens ?? null,
    reasoningTokens: state.reasoningTokens ?? null,
    creditsCharged: state.creditsCharged ?? null,
  };
}

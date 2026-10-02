"use client";

import { useEffect, type Dispatch, type SetStateAction } from "react";
import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import type { AgentPendingAsync } from "@/lib/zhiying/studio-agent/client";
import type { AgentMessage } from "@/lib/zhiying/agent-operation-model";
import { loadSessionSnapshot } from "./agent-session-history";

type Args = {
  pendingAsync: AgentPendingAsync | null;
  studioSessionId: string | null;
  setPendingAsync: Dispatch<SetStateAction<AgentPendingAsync | null>>;
  setAgentMessages: Dispatch<SetStateAction<AgentMessage[]>>;
  setBanner: (value: string) => void;
  startRunStream: (runId: string, streamUrl: string) => void;
};

// H4：挂起的 ASYNC wait 没有活跃 SSE——轮询 durable wait；消失即找续跑 run 重挂流。
export function usePendingAsyncPoll({
  pendingAsync, studioSessionId, setPendingAsync, setAgentMessages, setBanner, startRunStream,
}: Args) {
  const pendingAsyncWaitId = pendingAsync?.waitId ?? null;
  useEffect(() => {
    if (!pendingAsyncWaitId || !studioSessionId) return;
    const sessionId = studioSessionId;
    let cancelled = false;
    const tick = async () => {
      try {
        const pending = await studioAgentApi.listPendingAsync(sessionId);
        if (cancelled) return;
        if (pending) return;
        setPendingAsync(null);
        const open = await studioAgentApi.getOpenRun(sessionId).catch(() => null);
        if (cancelled) return;
        if (open && (open.status === "running" || open.status === "queued")) {
          setBanner("生成完成，Agent 继续执行…");
          startRunStream(open.id, `/api/v1/studio/agent/runs/${open.id}/events`);
        } else {
          // 续跑在两次轮询间已终态——直接重拉消息与快照态。
          const snap = await loadSessionSnapshot(sessionId, window.localStorage);
          if (cancelled) return;
          setAgentMessages(snap.messages);
          setBanner("生成已结束。");
        }
      } catch { /* 离线：保留 pendingAsync 下一轮再试 */ }
    };
    const timer = window.setInterval(() => { void tick(); }, 3000);
    void tick();
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [pendingAsyncWaitId, studioSessionId]);
}

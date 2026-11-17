"use client";

// 制作看板数据源（设计 §3.9 / §5.3）：会话级 hook，不复制到画布节点或全局 store。
// 批未终态时每 2 秒轮询 GET /generation-batches/{batchId}，终态即停；
// SSE 的 batch.submitted / batch.completed 只用来启动/停止轮询与生命周期提示，不判断最终状态。

import { useCallback, useEffect, useState } from "react";
import {
  cancelGenerationBatch, getGenerationBatch, getLatestSessionBatch, retryGenerationBatchItem,
  type AgentPendingAsync,
} from "@/lib/zhiying/studio-agent/client";
import { isBatchOpen } from "@/lib/zhiying/studio-agent/batch-approval";
import type { AgentBatchHint } from "@/lib/zhiying/studio-agent/run-stream-reducer";
import type { GenerationBatchDetail } from "@/lib/zhiying/studio-agent/types";

export type { AgentBatchHint };

const POLL_INTERVAL_MS = 2000;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "看板加载失败，请稍后重试。";
}

export function useAgentBatch({ sessionId, pendingAsync, hint }: {
  sessionId?: string | null;
  /** 刷新后唯一可恢复的批来源：durable async wait 的 operationId 即 batchId（单任务时为 taskId）。 */
  pendingAsync?: AgentPendingAsync | null;
  hint?: AgentBatchHint | null;
}) {
  const [batchId, setBatchId] = useState<string | null>(null);
  const [detail, setDetail] = useState<GenerationBatchDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const candidate = hint?.batchId ?? pendingAsync?.taskId ?? null;
  const completedHint = hint?.kind === "completed" ? hint.batchId : null;

  // 会话切换或候选 id 变化即重置：旧批数据不得跨会话复用。
  useEffect(() => {
    setBatchId(candidate);
    setDetail(null);
    setError(null);
  }, [sessionId, candidate]);

  // 没有显式候选（SSE hint / durable async wait）时按会话回查最近一批：
  // 刷新页面、切走再切回会话，都只能靠这条路径把看板接回来。
  useEffect(() => {
    if (!sessionId || candidate) return;
    let cancelled = false;
    void (async () => {
      try {
        const latest = await getLatestSessionBatch(sessionId);
        if (cancelled || !latest) return;
        // 已收口的批直接展示折叠摘要，不再进轮询；进行中的交回 batchId 走既有 2 秒轮询。
        if (isBatchOpen(latest.status)) {
          setBatchId(latest.batchId);
          return;
        }
        setDetail(latest);
        setError(null);
      } catch (caught) {
        if (!cancelled) setError(errorMessage(caught));
      }
    })();
    return () => { cancelled = true; };
  }, [sessionId, candidate]);

  useEffect(() => {
    if (!sessionId || !batchId) return;
    let cancelled = false;
    let timer: number | undefined;
    const stopAfterFirstFetch = completedHint === batchId;
    const tick = async () => {
      try {
        const next = await getGenerationBatch(batchId);
        if (cancelled) return;
        setDetail(next);
        setError(null);
        if (!isBatchOpen(next.status)) return;
      } catch (caught) {
        if (cancelled) return;
        // 404：这不是批（单任务 async wait），或批已不可见 —— 看板收起，不报错。
        if ((caught as { status?: number }).status === 404) {
          setDetail(null);
          setBatchId(null);
          return;
        }
        setError(errorMessage(caught));
      }
      if (stopAfterFirstFetch) return;
      timer = window.setTimeout(() => { void tick(); }, POLL_INTERVAL_MS);
    };
    void tick();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [sessionId, batchId, completedHint]);

  const cancel = useCallback(async () => {
    if (!batchId) return;
    try {
      setDetail(await cancelGenerationBatch(batchId));
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [batchId]);

  const retry = useCallback(async (index: number) => {
    if (!batchId) return;
    try {
      setDetail(await retryGenerationBatchItem(batchId, index));
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [batchId]);

  return { batchId, detail, error, cancel, retry };
}

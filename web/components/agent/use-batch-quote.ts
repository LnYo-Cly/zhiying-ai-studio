"use client";

// 批量审批卡的报价状态：勾选/模型/规格一变就按 300ms 防抖调 quote；首屏立即报价。
// 服务端是唯一权威（硬错误 422 / 余额 warning / 5 分钟 TTL），这里只做呈现与请求去抖。

import { useCallback, useEffect, useRef, useState } from "react";
import { quoteApproval } from "@/lib/zhiying/studio-agent/client";
import { QUOTE_DEBOUNCE_MS, batchItemsBody, quoteErrorsByIndex } from "@/lib/zhiying/studio-agent/batch-approval";
import type { BatchApprovalItemEdit, BatchQuote } from "@/lib/zhiying/studio-agent/types";

export type BatchQuoteState = {
  quote: BatchQuote | null;
  loading: boolean;
  expired: boolean;
  /** 服务端逐项硬错误（"item N: ..." 拆回按 index 呈现）。 */
  errorsByIndex: Record<number, string>;
  /** 整批错误（网络/审批失效等，不归属某一项）。 */
  quoteError: string | null;
  warnings: string[];
  requote: () => void;
};

export function useBatchQuote({ sessionId, waitId, edits, enabled }: {
  sessionId?: string | null;
  waitId?: string | null;
  edits: BatchApprovalItemEdit[];
  /** 全不选时不报价：空选择等同拒绝，服务端对 0 项直接 422。 */
  enabled: boolean;
}): BatchQuoteState {
  const [quote, setQuote] = useState<BatchQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [expired, setExpired] = useState(false);
  const [errorsByIndex, setErrorsByIndex] = useState<Record<number, string>>({});
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [requoteToken, setRequoteToken] = useState(0);
  const editsRef = useRef(edits);
  editsRef.current = edits;
  /** 首屏与显式「重新报价」立即请求；参数改动走防抖。 */
  const immediate = useRef(true);
  const sequence = useRef(0);
  const requestKey = JSON.stringify(batchItemsBody(edits));

  useEffect(() => {
    if (!enabled || !sessionId || !waitId) {
      sequence.current += 1;
      setQuote(null);
      setLoading(false);
      setErrorsByIndex({});
      setQuoteError(null);
      setExpired(false);
      return;
    }
    const current = ++sequence.current;
    setLoading(true);
    const delay = immediate.current ? 0 : QUOTE_DEBOUNCE_MS;
    immediate.current = false;
    const timer = window.setTimeout(() => {
      quoteApproval(sessionId, waitId, { items: batchItemsBody(editsRef.current) })
        .then((next) => {
          if (sequence.current !== current) return;
          setQuote(next);
          setErrorsByIndex({});
          setQuoteError(null);
        })
        .catch((error: unknown) => {
          if (sequence.current !== current) return;
          const message = error instanceof Error ? error.message : "报价失败，请重试。";
          const parsed = quoteErrorsByIndex(message);
          setQuote(null);
          setErrorsByIndex(parsed.byIndex);
          // 逐项错误已在行内呈现；只有整体失败才占整批错误行。
          setQuoteError(Object.keys(parsed.byIndex).length ? null : message);
        })
        .finally(() => {
          if (sequence.current === current) setLoading(false);
        });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [requestKey, enabled, sessionId, waitId, requoteToken]);

  // 5 分钟 TTL：到点只提示重新报价，不自动按新价提交（设计 §3.8 第 2 层）。
  useEffect(() => {
    setExpired(false);
    if (!quote) return;
    const remaining = new Date(quote.expiresAt).getTime() - Date.now();
    if (!Number.isFinite(remaining)) return;
    if (remaining <= 0) {
      setExpired(true);
      return;
    }
    const timer = window.setTimeout(() => setExpired(true), remaining);
    return () => window.clearTimeout(timer);
  }, [quote]);

  const requote = useCallback(() => {
    immediate.current = true;
    setRequoteToken((token) => token + 1);
  }, []);

  return {
    quote,
    loading,
    expired,
    errorsByIndex,
    quoteError,
    warnings: quote?.warnings ?? [],
    requote,
  };
}

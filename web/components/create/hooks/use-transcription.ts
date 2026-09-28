"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AuthError } from "@/lib/auth/auth-client";
import {
  fetchTranscription,
  requestTranscription,
  type Transcript,
} from "@/lib/zhiying/transcription";

/**
 * 转写面板数据流：挂载/assetId 变化时 GET；
 * - 404（transcript_not_found）→ empty（面板给「开始转写」入口）；
 * - POST（transcribe）进行中 busy=true；重转失败时保留旧数据仅置 error（面板横幅提示）。
 * IO 可注入便于测试/复用；generation 计数挡乱序回写。
 */
export type TranscriptionStatus = "loading" | "empty" | "ready" | "error";

export type TranscriptionIO = {
  fetchTranscript?: (assetId: string) => Promise<Transcript>;
  runTranscription?: (assetId: string) => Promise<Transcript>;
};

export function useTranscription(assetId: string, io?: TranscriptionIO) {
  const fetcher = io?.fetchTranscript ?? fetchTranscription;
  const runner = io?.runTranscription ?? requestTranscription;
  const [status, setStatus] = useState<TranscriptionStatus>("loading");
  const [transcript, setTranscript] = useState<Transcript | null>(null);
  const [error, setError] = useState<AuthError | null>(null);
  const [busy, setBusy] = useState(false);
  const generationRef = useRef(0);

  const reload = useCallback(async () => {
    const gen = ++generationRef.current;
    setStatus("loading");
    setError(null);
    try {
      const value = await fetcher(assetId);
      if (gen !== generationRef.current) return;
      setTranscript(value);
      setStatus("ready");
    } catch (cause) {
      if (gen !== generationRef.current) return;
      const err = cause as AuthError;
      if (err.code === "transcript_not_found") {
        setTranscript(null);
        setStatus("empty");
      } else {
        setError(err);
        setStatus("error");
      }
    }
  }, [assetId, fetcher]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const transcribe = useCallback(async () => {
    const gen = ++generationRef.current; // 进行中的 GET 一并作废，避免旧响应覆盖 POST 结果
    setBusy(true);
    setError(null);
    try {
      const value = await runner(assetId);
      if (gen !== generationRef.current) return;
      setTranscript(value);
      setStatus("ready");
    } catch (cause) {
      if (gen !== generationRef.current) return;
      setError(cause as AuthError);
      // 已有数据的重转失败保留 ready 态（横幅提示）；空数据失败落错误态。
      setStatus((s) => (s === "ready" ? s : "error"));
    } finally {
      if (gen === generationRef.current) setBusy(false);
    }
  }, [assetId, runner]);

  return { status, transcript, error, busy, reload, transcribe };
}

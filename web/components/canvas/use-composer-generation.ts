"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getComposerSubmission,
  quoteComposer,
  submitComposer,
} from "@/lib/zhiying/studio-agent/composer-client";
import type {
  ComposerDraft,
  ComposerOperation,
  ComposerQuote,
  ComposerSubmission,
} from "@/lib/zhiying/studio-agent/types";
import { readGenerationAutoAllow } from "./generation-confirm-prefs";
import { composeAnchoredPrompt, type VisualAnchorItem } from "./visual-anchor-summary";

export type ComposerQuoteState =
  | { status: "idle" | "loading"; data?: undefined; error?: undefined }
  | { status: "ready"; data: ComposerQuote; error?: undefined }
  | { status: "error"; data?: undefined; error: string };

export type ComposerSubmissionState = {
  status: ComposerSubmission["status"] | "idle";
  data: ComposerSubmission | null;
  error?: string;
};

type DraftInput = Omit<ComposerDraft, "clientRequestId">;

type Options = {
  draft: DraftInput;
  enabled?: boolean;
  modelCreditCost?: number | null;
  visualAnchors?: readonly VisualAnchorItem[];
  onSubmissionChange?: (submission: ComposerSubmission, submittedDraft?: DraftInput) => void;
  onOperationResult?: (operation: ComposerOperation, submission: ComposerSubmission) => void;
};

const ACTIVE_STATUSES = new Set<ComposerSubmission["status"]>(["queued", "running"]);

function makeClientRequestId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `composer_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function errorMessage(error: unknown) {
  return error instanceof Error && error.message ? error.message : "报价或提交失败，请稍后重试。";
}

function shouldRetryPolling(error: unknown) {
  const value = error as { status?: number; retryable?: boolean };
  if (value.status !== undefined) {
    const transient = value.status === 408 || value.status === 429 || value.status >= 500;
    return transient && value.retryable !== false;
  }
  return value.retryable !== false;
}

function isMeaningfulDraft(draft: DraftInput) {
  return Boolean(draft.prompt?.trim() || draft.richText || draft.references.length);
}

export function useComposerGeneration({ draft, enabled = true, modelCreditCost = null, visualAnchors, onSubmissionChange, onOperationResult }: Options) {
  const [quote, setQuote] = useState<ComposerQuoteState>({ status: "idle" });
  const [submission, setSubmission] = useState<ComposerSubmissionState>({ status: "idle", data: null });
  // P-D 人工闸门：报价就绪后先挂起为待确认，由 GenerationConfirmCard 放行才提交。
  const [pendingConfirm, setPendingConfirm] = useState<{ quote: ComposerQuote; draft: ComposerDraft } | null>(null);
  const currentDraftRef = useRef<ComposerDraft | null>(null);
  const submittedDraftRef = useRef<DraftInput | null>(null);
  const submitInFlightRef = useRef(false);
  const activeSubmissionIdRef = useRef<string | null>(null);
  const pendingOperationRef = useRef<ComposerOperation | null>(null);
  const onSubmissionChangeRef = useRef(onSubmissionChange);
  const onOperationResultRef = useRef(onOperationResult);
  onSubmissionChangeRef.current = onSubmissionChange;
  onOperationResultRef.current = onOperationResult;
  const resolvedDraft = useMemo<DraftInput>(() => {
    if (!visualAnchors?.length) return draft;
    const anchored = composeAnchoredPrompt(draft.prompt, visualAnchors);
    return anchored === draft.prompt ? draft : { ...draft, prompt: anchored };
  }, [draft, visualAnchors]);
  const draftKey = useMemo(() => JSON.stringify({
    ...resolvedDraft,
    prompt: resolvedDraft.prompt?.trim() || undefined,
  }), [resolvedDraft]);

  const publishSubmission = useCallback((next: ComposerSubmission) => {
    if (activeSubmissionIdRef.current && activeSubmissionIdRef.current !== next.submissionId) return;
    activeSubmissionIdRef.current = next.submissionId;
    setSubmission({ status: next.status, data: next, error: next.error?.message });
    onSubmissionChangeRef.current?.(next, submittedDraftRef.current ?? undefined);
    if (pendingOperationRef.current && !ACTIVE_STATUSES.has(next.status)) {
      const operation = pendingOperationRef.current;
      pendingOperationRef.current = null;
      onOperationResultRef.current?.(operation, next);
    }
  }, []);

  useEffect(() => {
    currentDraftRef.current = null;
    submittedDraftRef.current = null;
    activeSubmissionIdRef.current = null;
    pendingOperationRef.current = null;
    setPendingConfirm(null);
    setSubmission({ status: "idle", data: null });
    setQuote({ status: "idle" });
    if (!enabled || !isMeaningfulDraft(resolvedDraft)) return;

    currentDraftRef.current = { ...resolvedDraft, clientRequestId: makeClientRequestId() };
  }, [draftKey, enabled]);

  useEffect(() => {
    if (quote.status !== "ready") return;
    const delay = Math.max(0, Date.parse(quote.data.expiresAt) - Date.now());
    const timer = window.setTimeout(() => {
      setQuote({ status: "idle" });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [quote]);

  useEffect(() => {
    const active = submission.data;
    if (!active || !ACTIVE_STATUSES.has(active.status)) return;
    let disposed = false;
    let timer: number | undefined;
    let failures = 0;
    const poll = async () => {
      try {
        const next = await getComposerSubmission(active.submissionId);
        if (disposed || activeSubmissionIdRef.current !== active.submissionId) return;
        failures = 0;
        publishSubmission(next);
        if (ACTIVE_STATUSES.has(next.status)) timer = window.setTimeout(poll, 900);
      } catch (error) {
        if (disposed || activeSubmissionIdRef.current !== active.submissionId) return;
        const message = errorMessage(error);
        setSubmission((current) => ({ ...current, error: message }));
        failures += 1;
        if (shouldRetryPolling(error) && failures < 5) {
          timer = window.setTimeout(poll, Math.min(5000, 900 * 2 ** (failures - 1)));
        } else {
          publishSubmission({
            ...active,
            status: "failed",
            error: { code: "submission_poll_failed", message },
          });
        }
      }
    };
    timer = window.setTimeout(poll, 900);
    return () => {
      disposed = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [publishSubmission, submission.data?.submissionId, submission.data?.status]);

  const isQuoteExpired = quote.status === "ready" && Date.parse(quote.data.expiresAt) <= Date.now();
  const canSubmit = Boolean(enabled && isMeaningfulDraft(resolvedDraft))
    && quote.status !== "loading"
    && !pendingConfirm
    && !(submission.status === "queued" || submission.status === "running");

  const submit = useCallback(async (overrideDraft?: DraftInput) => {
    const baseDraft = overrideDraft
      ? {
          ...overrideDraft,
          prompt: visualAnchors?.length ? composeAnchoredPrompt(overrideDraft.prompt, visualAnchors) : overrideDraft.prompt,
          clientRequestId: makeClientRequestId(),
        }
      : currentDraftRef.current;
    if (!baseDraft || !isMeaningfulDraft(baseDraft) || !canSubmit || submitInFlightRef.current) return null;
    submitInFlightRef.current = true;
    // 幂等（§11.14）：clientRequestId 随草稿铸一次（draftKey effect），重试/重复提交
    // 复用同一 id——后端幂等键才生效；显式覆盖草稿（如草稿升正片）则铸新幂等键。
    const generateDraft: ComposerDraft = { ...baseDraft, operation: "generate" };
    if (!overrideDraft) currentDraftRef.current = generateDraft;
    submittedDraftRef.current = generateDraft;
    activeSubmissionIdRef.current = null;
    pendingOperationRef.current = "generate";
    setQuote({ status: "loading" });
    try {
      const nextQuote = await quoteComposer(generateDraft);
      setQuote({ status: "ready", data: nextQuote });
      // P-D：付费生成提交前先挂起待确认；「不再询问」偏好直接放行。
      if (!readGenerationAutoAllow()) {
        setPendingConfirm({ quote: nextQuote, draft: generateDraft });
        return "pending" as const;
      }
      setSubmission({ status: "queued", data: null });
      const result = await submitComposer(nextQuote.quoteId, generateDraft).catch((error) => {
        activeSubmissionIdRef.current = null;
        pendingOperationRef.current = null;
        setSubmission({ status: "failed", data: null, error: errorMessage(error) });
        return null;
      });
      if (result) publishSubmission(result);
      return result;
    } catch (error) {
      activeSubmissionIdRef.current = null;
      pendingOperationRef.current = null;
      setQuote({ status: "error", error: errorMessage(error) });
      setSubmission({ status: "failed", data: null, error: errorMessage(error) });
      return null;
    } finally {
      submitInFlightRef.current = false;
    }
  }, [canSubmit, publishSubmission, visualAnchors]);

  /** 确认卡放行：沿用已展示的报价提交；报价在等待期间过期则先重新报价。 */
  const confirmPendingGeneration = useCallback(async () => {
    const pending = pendingConfirm;
    if (!pending || submitInFlightRef.current) return null;
    submitInFlightRef.current = true;
    submittedDraftRef.current = pending.draft;
    setPendingConfirm(null);
    setSubmission({ status: "queued", data: null });
    try {
      let activeQuote = pending.quote;
      if (Date.parse(activeQuote.expiresAt) <= Date.now()) {
        setQuote({ status: "loading" });
        activeQuote = await quoteComposer(pending.draft);
        setQuote({ status: "ready", data: activeQuote });
      }
      const result = await submitComposer(activeQuote.quoteId, pending.draft).catch((error) => {
        activeSubmissionIdRef.current = null;
        pendingOperationRef.current = null;
        setSubmission({ status: "failed", data: null, error: errorMessage(error) });
        return null;
      });
      if (result) publishSubmission(result);
      return result;
    } catch (error) {
      activeSubmissionIdRef.current = null;
      pendingOperationRef.current = null;
      setQuote({ status: "error", error: errorMessage(error) });
      setSubmission({ status: "failed", data: null, error: errorMessage(error) });
      return null;
    } finally {
      submitInFlightRef.current = false;
    }
  }, [pendingConfirm, publishSubmission]);

  const cancelPendingGeneration = useCallback(() => {
    setPendingConfirm(null);
    pendingOperationRef.current = null;
    setSubmission({ status: "idle", data: null });
  }, []);

  const submitOperation = useCallback(async (operation: ComposerOperation) => {
    const activeDraft = currentDraftRef.current;
    if (!activeDraft || !activeDraft.prompt?.trim() || submitInFlightRef.current) return null;
    submitInFlightRef.current = true;
    const nextDraft: ComposerDraft = { ...activeDraft, operation, clientRequestId: makeClientRequestId() };
    activeSubmissionIdRef.current = null;
    pendingOperationRef.current = operation;
    setQuote({ status: "loading" });
    setSubmission({ status: "queued", data: null });
    try {
      const nextQuote = await quoteComposer(nextDraft);
      setQuote({ status: "ready", data: nextQuote });
      const result = await submitComposer(nextQuote.quoteId, nextDraft);
      publishSubmission(result);
      return result;
    } catch (error) {
      pendingOperationRef.current = null;
      setQuote({ status: "error", error: errorMessage(error) });
      setSubmission({ status: "failed", data: null, error: errorMessage(error) });
      return null;
    } finally {
      submitInFlightRef.current = false;
    }
  }, [publishSubmission]);

  return {
    quote,
    submission,
    pendingConfirm,
    estimatedCredits: modelCreditCost ?? (quote.status === "ready" ? quote.data.estimatedCredits : null),
    balance: quote.status === "ready" ? quote.data.balance : null,
    isQuoteExpired,
    canSubmit,
    submit,
    confirmPendingGeneration,
    cancelPendingGeneration,
    translate: () => submitOperation("translate"),
  };
}

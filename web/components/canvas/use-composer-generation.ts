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
  onSubmissionChange?: (submission: ComposerSubmission) => void;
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

function isMeaningfulDraft(draft: DraftInput) {
  return Boolean(draft.prompt?.trim() || draft.richText || draft.references.length);
}

export function useComposerGeneration({ draft, enabled = true, modelCreditCost = null, onSubmissionChange, onOperationResult }: Options) {
  const [quote, setQuote] = useState<ComposerQuoteState>({ status: "idle" });
  const [submission, setSubmission] = useState<ComposerSubmissionState>({ status: "idle", data: null });
  const currentDraftRef = useRef<ComposerDraft | null>(null);
  const submitInFlightRef = useRef(false);
  const activeSubmissionIdRef = useRef<string | null>(null);
  const pendingOperationRef = useRef<ComposerOperation | null>(null);
  const onSubmissionChangeRef = useRef(onSubmissionChange);
  const onOperationResultRef = useRef(onOperationResult);
  onSubmissionChangeRef.current = onSubmissionChange;
  onOperationResultRef.current = onOperationResult;
  const draftKey = useMemo(() => JSON.stringify({
    ...draft,
    prompt: draft.prompt?.trim() || undefined,
  }), [draft]);

  const publishSubmission = useCallback((next: ComposerSubmission) => {
    if (activeSubmissionIdRef.current && activeSubmissionIdRef.current !== next.submissionId) return;
    activeSubmissionIdRef.current = next.submissionId;
    setSubmission({ status: next.status, data: next, error: next.error?.message });
    onSubmissionChangeRef.current?.(next);
    if (pendingOperationRef.current && !ACTIVE_STATUSES.has(next.status)) {
      const operation = pendingOperationRef.current;
      pendingOperationRef.current = null;
      onOperationResultRef.current?.(operation, next);
    }
  }, []);

  useEffect(() => {
    currentDraftRef.current = null;
    activeSubmissionIdRef.current = null;
    pendingOperationRef.current = null;
    setSubmission({ status: "idle", data: null });
    setQuote({ status: "idle" });
    if (!enabled || !isMeaningfulDraft(draft)) return;

    currentDraftRef.current = { ...draft, clientRequestId: makeClientRequestId() };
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
    if (!submission.data || !ACTIVE_STATUSES.has(submission.data.status)) return;
    const timer = window.setTimeout(() => {
      const submissionId = submission.data!.submissionId;
      void getComposerSubmission(submission.data!.submissionId)
        .then((next) => {
          if (activeSubmissionIdRef.current === submissionId) publishSubmission(next);
        })
        .catch((error) => {
          if (activeSubmissionIdRef.current === submissionId) {
            setSubmission((current) => ({ ...current, error: errorMessage(error) }));
          }
        });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [publishSubmission, submission.data?.submissionId, submission.data?.status]);

  const isQuoteExpired = quote.status === "ready" && Date.parse(quote.data.expiresAt) <= Date.now();
  const canSubmit = Boolean(enabled && isMeaningfulDraft(draft))
    && quote.status !== "loading"
    && !(submission.status === "queued" || submission.status === "running");

  const submit = useCallback(async () => {
    const activeDraft = currentDraftRef.current;
    if (!activeDraft || !canSubmit || submitInFlightRef.current) return null;
    submitInFlightRef.current = true;
    const generateDraft: ComposerDraft = { ...activeDraft, operation: "generate", clientRequestId: makeClientRequestId() };
    currentDraftRef.current = generateDraft;
    activeSubmissionIdRef.current = null;
    pendingOperationRef.current = "generate";
    setSubmission({ status: "queued", data: null });
    setQuote({ status: "loading" });
    try {
      const nextQuote = await quoteComposer(generateDraft);
      setQuote({ status: "ready", data: nextQuote });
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
  }, [canSubmit, publishSubmission]);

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
    estimatedCredits: modelCreditCost ?? (quote.status === "ready" ? quote.data.estimatedCredits : null),
    balance: quote.status === "ready" ? quote.data.balance : null,
    isQuoteExpired,
    canSubmit,
    submit,
    translate: () => submitOperation("translate"),
  };
}

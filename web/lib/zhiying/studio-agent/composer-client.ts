import { api } from "@/lib/auth/auth-client";
import type { OptimizeRequestBody, OptimizeResult } from "@/lib/zhiying/prompt-optimizer";
import type {
  ComposerDraft,
  ComposerQuote,
  ComposerSubmission,
  ModelCatalogItem,
} from "./types";

export function listComposerModels(modality: ComposerDraft["modality"]) {
  return api<ModelCatalogItem[]>(`/api/v1/studio/models?modality=${encodeURIComponent(modality)}&composerCapabilities=true`);
}

export function quoteComposer(draft: ComposerDraft) {
  return api<ComposerQuote>("/api/v1/composer/quote", { method: "POST", body: draft });
}

export function submitComposer(quoteId: string, draft: ComposerDraft) {
  return api<ComposerSubmission>("/api/v1/composer/submissions", {
    method: "POST",
    body: { quoteId, draft },
  });
}

export function getComposerSubmission(submissionId: string) {
  return api<ComposerSubmission>(`/api/v1/composer/submissions/${encodeURIComponent(submissionId)}`);
}

export function cancelComposerSubmission(submissionId: string) {
  return api<ComposerSubmission>(`/api/v1/composer/submissions/${encodeURIComponent(submissionId)}/cancel`, {
    method: "POST",
  });
}

/** 提示词优化器：轻量直调（不经 quote/submit），AbortSignal 即取消语义。 */
export function optimizePrompt(body: OptimizeRequestBody, signal?: AbortSignal) {
  return api<OptimizeResult>("/api/v1/composer/optimize", { method: "POST", body, signal });
}

import { api } from "@/lib/auth/auth-client";

/** 契约：GET /api/v1/admin/composer-submissions（P3 缺口 6，跨用户审计） */

export type ComposerSubmissionItem = {
  submissionId: string;
  userId: string;
  status: string;
  modality: string;
  taskId: string | null;
  reservedCredits: number;
  progress: number;
  attemptCount: number;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export type ComposerSubmissionPage = {
  items: ComposerSubmissionItem[];
  total: number;
  page: number;
  size: number;
};

export type ComposerSubmissionDetail = ComposerSubmissionItem & {
  clientRequestId: string | null;
  quoteId: string | null;
  draftFingerprint: string | null;
  draftJson: string | null;
  resultJson: string | null;
};

export function listComposerSubmissions(params: {
  status?: string;
  modality?: string;
  userId?: string;
  page?: number;
  pageSize?: number;
} = {}) {
  const query = new URLSearchParams();
  if (params.status?.trim()) query.set("status", params.status.trim());
  if (params.modality?.trim()) query.set("modality", params.modality.trim());
  if (params.userId?.trim()) query.set("userId", params.userId.trim());
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("pageSize", String(params.pageSize));
  const qs = query.toString();
  return api<ComposerSubmissionPage>(
    `/api/v1/admin/composer-submissions${qs ? `?${qs}` : ""}`,
  );
}

export function getComposerSubmission(submissionId: string) {
  return api<ComposerSubmissionDetail>(
    `/api/v1/admin/composer-submissions/${encodeURIComponent(submissionId)}`,
  );
}

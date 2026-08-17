import { api } from "@/lib/auth/auth-client";

export type PublicationStatus = "queued" | "reviewing" | "published" | "rejected";

export type AdminPublicationRow = {
  id: string;
  ownerUserId: string;
  projectId: string;
  workType: string;
  title: string;
  description?: string | null;
  videoAssetId: string;
  coverAssetId: string;
  processVisibility: string;
  tipMinimumCredits?: number | null;
  status: PublicationStatus;
  workId?: string | null;
  rejectionCode?: string | null;
  rejectionMessage?: string | null;
  authorDisplayName?: string | null;
  publishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export function listPublications(params?: { status?: string; limit?: number }) {
  const search = new URLSearchParams();
  if (params?.status) search.set("status", params.status);
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  return api<AdminPublicationRow[]>(`/api/v1/admin/publications${qs ? `?${qs}` : ""}`);
}

export function reviewPublication(
  id: string,
  body: { decision: "approve" | "reject"; rejectionCode?: string; rejectionMessage?: string },
) {
  return api<AdminPublicationRow>(`/api/v1/admin/publications/${encodeURIComponent(id)}/review`, {
    method: "POST",
    body,
  });
}

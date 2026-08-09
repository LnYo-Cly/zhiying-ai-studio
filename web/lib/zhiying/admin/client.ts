import { api } from "@/lib/auth/auth-client";
import type { PlanRow } from "@/lib/zhiying/billing/types";

/** Provider 行 —— GET /api/v1/admin/providers */
export type ProviderRow = {
  id: string;
  platformCode: string;
  displayName: string;
  baseUrl: string;
  apiKeyConfigured: boolean;
  enabled: boolean;
  sortOrder: number;
  credentialName?: string;
  credentialPurpose?: string;
};

type AdminOkResponse = { ok: boolean };

/** 用户积分响应 —— GET /api/v1/admin/users/{userId}/credits */
export type UserCreditsResponse = {
  userId: string;
  balance: number;
  plan: string;
};

/** Provider 的 POST body */
export type ProviderUpsertBody = {
  id: string;
  platformCode: string;
  displayName: string;
  baseUrl: string;
  apiKey: string;
  credentialName: string;
  credentialPurpose: "general" | "text" | "image" | "video" | "audio";
  enabled: boolean;
  sortOrder: number;
};

/** Plan 的 POST body */
export type PlanUpsertBody = {
  id: string;
  name: string;
  priceCents: number;
  creditsMonthly: number;
  modelTier: string;
  maxConcurrentGen: number;
  enabled: boolean;
  sortOrder: number;
};

/* ── Provider ── */

export function listProviders() {
  return api<ProviderRow[]>("/api/v1/admin/providers");
}

export function upsertProvider(body: ProviderUpsertBody) {
  return api<AdminOkResponse>("/api/v1/admin/providers", { method: "POST", body });
}

export function deleteProvider(id: string) {
  return api<AdminOkResponse>(`/api/v1/admin/providers/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/* ── Plan ── */

export function listPlans() {
  return api<PlanRow[]>("/api/v1/admin/plans");
}

export function upsertPlan(body: PlanUpsertBody) {
  return api<PlanRow>("/api/v1/admin/plans", { method: "POST", body });
}

/* ── User credits & subscription ── */

export function getUserCredits(userId: string) {
  return api<UserCreditsResponse>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/credits`,
  );
}

export function grantCredits(
  userId: string,
  body: { amount: number; note?: string },
) {
  return api<UserCreditsResponse>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/credits/grant`,
    { method: "POST", body },
  );
}

export function assignSubscription(
  userId: string,
  body: { planId: string },
) {
  return api<UserCreditsResponse>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/subscription`,
    { method: "POST", body },
  );
}

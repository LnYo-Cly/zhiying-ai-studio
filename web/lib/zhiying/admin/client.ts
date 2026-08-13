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

/* ── Model catalog（可用模型）── 后端 ModelDefinitionResponseDTO */

/** GET /api/v1/admin/models 行 —— 镜像后端 ModelDefinitionResponseDTO */
export type ModelRow = {
  id: string;
  modality: string;
  providerInstanceId: string;
  protocol: string;
  displayName: string;
  contextWindowTokens: number | null;
  supportsVision: boolean;
  supportsTools: boolean;
  enabled: boolean;
  metadataJson: string | null;
  creditCost: number;
  minModelTier: string | null;
};

/** POST /api/v1/admin/models body —— 镜像后端 SaveModelCatalogRequestDTO */
export type ModelSaveBody = {
  id: string;
  modality: string;
  providerInstanceId: string;
  protocol: string;
  displayName: string;
  contextWindowTokens: number | null;
  supportsVision: boolean;
  supportsTools: boolean;
  enabled: boolean;
  metadataJson: string | null;
  creditCost: number | null;
  minModelTier: string | null;
};

export function listModels() {
  return api<ModelRow[]>("/api/v1/admin/models");
}

export function saveModel(body: ModelSaveBody) {
  return api<ModelRow>("/api/v1/admin/models", { method: "POST", body });
}

/* ── RBAC 权限（角色 ↔ 权限码）── */

/** GET /api/v1/admin/permissions 行 —— PermissionResponseDTO */
export type PermissionRow = {
  code: string;
  name: string;
  module: string;
  description: string | null;
};

export function listPermissions() {
  return api<PermissionRow[]>("/api/v1/admin/permissions");
}

export function listRolePermissions(role: string) {
  return api<string[]>(
    `/api/v1/admin/roles/${encodeURIComponent(role)}/permissions`,
  );
}

export function replaceRolePermissions(
  role: string,
  permissionCodes: string[],
) {
  return api<{ ok: boolean }>(
    `/api/v1/admin/roles/${encodeURIComponent(role)}/permissions`,
    { method: "PUT", body: { permissionCodes } },
  );
}

/* ── 用户列表（Admin）── */

/** GET /api/v1/admin/users?q= 行 —— UserSummaryResponseDTO */
export type UserSummaryRow = {
  id: string;
  email: string;
  displayName: string | null;
  role: string;
  status: string;
  createdAt: string | null;
};

export function listUsers(q?: string) {
  const query = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  return api<UserSummaryRow[]>(`/api/v1/admin/users${query}`);
}

/* ── 公告管理（Admin）── portal_announcement */

/** GET /api/v1/admin/announcements 行 —— AnnouncementResponseDTO */
export type AnnouncementRow = {
  id: string;
  label: string;
  body: string;
  actionType: string | null;
  actionRef: string | null;
  expiresAt: string | null;
  dismissible: boolean;
  enabled: boolean;
  sortOrder: number;
  createdAt: string | null;
  updatedAt: string | null;
};

/** POST /api/v1/admin/announcements body —— SaveAnnouncementRequestDTO */
export type AnnouncementSaveBody = {
  id: string;
  label: string;
  body: string;
  actionType: string | null;
  actionRef: string | null;
  expiresAt: string | null;
  dismissible: boolean;
  enabled: boolean;
  sortOrder: number;
};

export function listAnnouncements() {
  return api<AnnouncementRow[]>("/api/v1/admin/announcements");
}

export function upsertAnnouncement(body: AnnouncementSaveBody) {
  return api<AnnouncementRow>("/api/v1/admin/announcements", {
    method: "POST",
    body,
  });
}

export function deleteAnnouncement(id: string) {
  return api<{ ok: boolean }>(
    `/api/v1/admin/announcements/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

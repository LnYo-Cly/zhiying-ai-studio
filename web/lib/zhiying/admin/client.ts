import { api } from "@/lib/auth/auth-client";
import type { PlanRow } from "@/lib/zhiying/billing/types";

export type { PlanRow };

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
  /** plan→feature 门（entitlements-v1）旗标映射。 */
  entitlements: Record<string, boolean>;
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

/** GET /api/v1/admin/users/{userId}/credits/ledger —— 镜像 LedgerEntryResponseDTO */
export type CreditLedgerRow = {
  id: string;
  userId: string;
  type: string;
  amount: number;
  balanceAfter: number;
  refType: string | null;
  refId: string | null;
  note: string | null;
  createdAt: string | null;
};

export function listUserCreditLedger(userId: string, limit = 30) {
  return api<CreditLedgerRow[]>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/credits/ledger?limit=${encodeURIComponent(limit)}`,
  );
}

export function grantCredits(
  userId: string,
  body: { amount: number; note?: string },
) {
  return api<{ ok: boolean; balance: number }>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/credits/grant`,
    { method: "POST", body },
  );
}

export function assignSubscription(
  userId: string,
  body: { planId: string },
) {
  return api<{ ok: boolean }>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/subscription`,
    { method: "POST", body },
  );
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

export function updateUserStatus(userId: string, status: "active" | "disabled" | "banned") {
  return api<UserSummaryRow>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/status`,
    { method: "POST", body: { status } },
  );
}

export function updateUserRole(userId: string, role: "user" | "staff" | "admin") {
  return api<UserSummaryRow>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/role`,
    { method: "POST", body: { role } },
  );
}

export function kickoutUser(userId: string) {
  return api<{ ok: boolean }>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/kickout`,
    { method: "POST", body: {} },
  );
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

/* ── Skill 目录（Admin）── AgentSkillResponseDTO / SaveAgentSkillRequestDTO */

export type SkillRow = {
  id: string;
  runtimeName: string;
  displayName: string;
  description: string | null;
  iconAssetId: string | null;
  category: string | null;
  priceCredits: number;
  enabled: boolean;
  disableModelInvocation: boolean;
  sortOrder: number;
  content: string | null;
};

export type SkillSaveBody = {
  id: string;
  runtimeName: string;
  displayName: string;
  description?: string | null;
  iconAssetId?: string | null;
  category?: string | null;
  priceCredits?: number | null;
  enabled?: boolean | null;
  disableModelInvocation?: boolean | null;
  sortOrder?: number | null;
  content?: string | null;
};

export function listSkills() {
  return api<SkillRow[]>("/api/v1/admin/skills");
}

export function saveSkill(body: SkillSaveBody) {
  return api<SkillRow>("/api/v1/admin/skills", { method: "POST", body });
}

export function deleteSkill(id: string) {
  return api<{ ok: boolean }>("/api/v1/admin/skills/delete", {
    method: "POST",
    body: { id },
  });
}

/* ── 支付订单（Admin）── */
export type OrderRow = {
  id: string;
  userId: string;
  amountCents: number;
  credits: number;
  planId?: string;
  status: string;
  gateway: string;
  gatewayOrderId: string;
  gatewayPayUrl?: string;
  gatewayCallbackData?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
};

export function listOrders(page = 1, size = 20) {
  return api<OrderRow[]>(
    `/api/v1/admin/orders?page=${encodeURIComponent(page)}&size=${encodeURIComponent(size)}`,
  );
}

/* ── 审计日志（operations_audit_log）── */
export type AuditLogRow = {
  id: string;
  actorUserId: string | null;
  action: string;
  target: string;
  result: string;
  requestId: string | null;
  metadata: string | null;
  createdAt: string;
};

export type AuditLogPage = {
  items: AuditLogRow[];
  total: number;
  page: number;
  size: number;
};

export function listAuditLogs(params: {
  q?: string;
  actionPrefix?: string;
  page?: number;
  size?: number;
  days?: number;
}) {
  const query = new URLSearchParams();
  if (params.q?.trim()) query.set("q", params.q.trim());
  if (params.actionPrefix?.trim()) query.set("actionPrefix", params.actionPrefix.trim());
  if (params.page) query.set("page", String(params.page));
  if (params.size) query.set("size", String(params.size));
  if (params.days) query.set("days", String(params.days));
  const qs = query.toString();
  return api<AuditLogPage>(`/api/v1/admin/audit-logs${qs ? `?${qs}` : ""}`);
}

/* ── Feature flags（operations_feature_flag）── */
export type FeatureFlagRow = {
  key: string;
  enabled: boolean;
  hasDbOverride: boolean;
  envDefault: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
};

export function listFeatureFlags() {
  return api<FeatureFlagRow[]>("/api/v1/admin/feature-flags");
}

export function saveFeatureFlag(body: { key: string; enabled: boolean }) {
  return api<FeatureFlagRow>("/api/v1/admin/feature-flags", { method: "POST", body });
}

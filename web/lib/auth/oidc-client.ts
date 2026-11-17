import { api } from "@/lib/auth/auth-client";
import { sanitizeReturnTo } from "@/lib/auth/return-to";

export type OidcProviderSummary = {
  code: string;
  displayName: string;
};

export type ExternalAccount = {
  id: string;
  providerCode: string;
  providerName: string;
  linkedAt: string;
  lastLoginAt: string | null;
};

export type LoginMethods = {
  password: boolean;
  canUnlink: boolean;
  externalAccounts: ExternalAccount[];
};

export function listOidcProviders() {
  return api<OidcProviderSummary[]>("/api/v1/auth/oidc/providers", { auth: false });
}

/** 整页导航地址：由浏览器跟随 302，不能换成 fetch 或 router.push。 */
export function oidcAuthorizeHref(code: string, returnTo?: string) {
  return `/api/backend/api/v1/auth/oidc/${encodeURIComponent(code)}/authorize?returnTo=${encodeURIComponent(sanitizeReturnTo(returnTo))}`;
}

export function loginPageSsoHref(returnTo?: string) {
  return `/login?returnTo=${encodeURIComponent(sanitizeReturnTo(returnTo))}`;
}

export function getLoginMethods() {
  return api<LoginMethods>("/api/v1/auth/login-methods");
}

export function linkOidcProvider(code: string) {
  return api<{ authorizeUrl: string }>(`/api/v1/auth/oidc/${encodeURIComponent(code)}/link`, {
    method: "POST",
    body: {},
  });
}

export function unlinkExternalAccount(id: string) {
  return api<void>(`/api/v1/auth/external-accounts/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

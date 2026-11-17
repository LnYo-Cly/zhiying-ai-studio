import { api } from "@/lib/auth/auth-client";

export type OidcEmailLinkMode = "manual" | "auto";
export type OidcDefaultRole = "user" | "staff";

export type OidcProviderRow = {
  id: string;
  code: string;
  displayName: string;
  issuer: string;
  clientId: string;
  clientSecretConfigured: boolean;
  scopes: string;
  signingAlgs: string;
  allowedEmailDomains: string;
  enforceForDomains: string;
  autoProvision: boolean;
  emailLinkMode: OidcEmailLinkMode;
  defaultRole: OidcDefaultRole;
  fetchUserinfo: boolean;
  enabled: boolean;
};

export type OidcProviderUpsertBody = {
  code: string;
  displayName: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
  scopes: string;
  signingAlgs: string;
  allowedEmailDomains: string;
  enforceForDomains: string;
  autoProvision: boolean;
  emailLinkMode: OidcEmailLinkMode;
  defaultRole: OidcDefaultRole;
  fetchUserinfo: boolean;
  enabled: boolean;
};

export const EMPTY_OIDC_PROVIDER: OidcProviderUpsertBody = {
  code: "",
  displayName: "",
  issuer: "",
  clientId: "",
  clientSecret: "",
  scopes: "openid email profile",
  signingAlgs: "RS256",
  allowedEmailDomains: "",
  enforceForDomains: "",
  autoProvision: false,
  emailLinkMode: "manual",
  defaultRole: "user",
  fetchUserinfo: false,
  enabled: false,
};

export function toOidcProviderForm(row: OidcProviderRow): OidcProviderUpsertBody {
  return {
    code: row.code,
    displayName: row.displayName,
    issuer: row.issuer,
    clientId: row.clientId,
    clientSecret: "",
    scopes: row.scopes,
    signingAlgs: row.signingAlgs,
    allowedEmailDomains: row.allowedEmailDomains,
    enforceForDomains: row.enforceForDomains,
    autoProvision: row.autoProvision,
    emailLinkMode: row.emailLinkMode,
    defaultRole: row.defaultRole,
    fetchUserinfo: row.fetchUserinfo,
    enabled: row.enabled,
  };
}

export function listOidcProviderConfigs() {
  return api<OidcProviderRow[]>("/api/v1/admin/oidc-providers");
}

export function createOidcProviderConfig(body: OidcProviderUpsertBody) {
  return api<OidcProviderRow>("/api/v1/admin/oidc-providers", { method: "POST", body });
}

export function updateOidcProviderConfig(id: string, body: OidcProviderUpsertBody) {
  return api<OidcProviderRow>(`/api/v1/admin/oidc-providers/${encodeURIComponent(id)}`, {
    method: "PUT",
    body,
  });
}

export function deleteOidcProviderConfig(id: string) {
  return api<void>(`/api/v1/admin/oidc-providers/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

import { api } from "@/lib/auth/auth-client";

/** 用户级 BYOK 凭据行 —— GET /api/v1/me/provider-credentials */
export type UserProviderCredentialRow = {
  platformCode: string;
  platformName: string;
  configured: boolean;
  enabled: boolean;
  baseUrl: string | null;
  secretLast4: string | null;
  updatedAt: string | null;
};

/** PUT body；apiKey 留空表示保持已存密钥不变 */
export type SaveUserProviderCredentialBody = {
  apiKey?: string;
  baseUrl?: string;
  enabled?: boolean;
};

export function listProviderCredentials() {
  return api<UserProviderCredentialRow[]>("/api/v1/me/provider-credentials");
}

export function saveProviderCredential(platformCode: string, body: SaveUserProviderCredentialBody) {
  return api<UserProviderCredentialRow>(
    `/api/v1/me/provider-credentials/${encodeURIComponent(platformCode)}`,
    { method: "PUT", body }
  );
}

export function deleteProviderCredential(platformCode: string) {
  return api<void>(
    `/api/v1/me/provider-credentials/${encodeURIComponent(platformCode)}`,
    { method: "DELETE" }
  );
}

/** POST /{platformCode}/test 响应 —— status: ok | invalid_key | unreachable | unsupported | error */
export type ProviderCredentialTestResult = {
  status: "ok" | "invalid_key" | "unreachable" | "unsupported" | "error";
  message: string;
  latencyMs: number;
};

/** 连通性测试；apiKey/baseUrl 留空时使用已存凭据与渠道默认地址 */
export function testProviderCredential(
  platformCode: string,
  body: { apiKey?: string; baseUrl?: string } = {}
) {
  return api<ProviderCredentialTestResult>(
    `/api/v1/me/provider-credentials/${encodeURIComponent(platformCode)}/test`,
    { method: "POST", body }
  );
}

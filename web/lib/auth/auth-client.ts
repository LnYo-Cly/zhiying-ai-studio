export type AuthUser = {
  userId: string;
  email: string;
  displayName: string;
  roles: string[];
};

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  accessExpiresInSeconds: number;
  refreshExpiresInSeconds: number;
  user: AuthUser;
};

export type EmailVerificationSent = {
  email: string;
  expiresInSeconds: number;
};

export type AuthError = Error & {
  code?: string;
  requestId?: string;
  retryable?: boolean;
  status?: number;
};

type ApiErrorEnvelope = {
  error?: {
    code?: string;
    message?: string;
    retryable?: boolean;
    requestId?: string;
  };
};

const ACCESS_TOKEN_KEY = "zhiying.accessToken.v1";
const ACCESS_EXPIRES_AT_KEY = "zhiying.accessExpiresAt.v1";
const USER_KEY = "zhiying.user.v1";

let refreshTokenInMemory = "";

export async function registerWithEmail(input: { email: string; password: string; displayName?: string }) {
  return api<EmailVerificationSent>("/api/v1/auth/register", { method: "POST", body: input });
}

export async function loginWithEmail(input: { email: string; password: string }) {
  const session = await api<AuthSession>("/api/v1/auth/login", { method: "POST", body: input });
  saveSession(session);
  return session;
}

export async function verifyEmailToken(token: string) {
  const session = await api<AuthSession>("/api/v1/auth/verify-email", { method: "POST", body: { token } });
  saveSession(session);
  return session;
}

export async function fetchCurrentUser() {
  const token = getAccessToken();
  if (!token) return null;
  try {
    return await api<AuthUser>("/api/v1/auth/me", { token });
  } catch (error) {
    clearSession();
    throw error;
  }
}

export async function logout() {
  const token = getAccessToken();
  const refreshToken = refreshTokenInMemory;
  clearSession();
  if (token || refreshToken) {
    await api<void>("/api/v1/auth/logout", { method: "POST", token, body: { refreshToken } }).catch(() => undefined);
  }
}

export function getStoredUser() {
  if (typeof window === "undefined") return null;
  const raw = window.sessionStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function getAccessToken() {
  if (typeof window === "undefined") return "";
  const expiresAt = Number(window.sessionStorage.getItem(ACCESS_EXPIRES_AT_KEY) ?? 0);
  if (expiresAt && Date.now() > expiresAt) {
    window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    return "";
  }
  return window.sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? "";
}

function saveSession(session: AuthSession) {
  refreshTokenInMemory = session.refreshToken;
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(ACCESS_TOKEN_KEY, session.accessToken);
  window.sessionStorage.setItem(ACCESS_EXPIRES_AT_KEY, String(Date.now() + session.accessExpiresInSeconds * 1000));
  window.sessionStorage.setItem(USER_KEY, JSON.stringify(session.user));
}

function clearSession() {
  refreshTokenInMemory = "";
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  window.sessionStorage.removeItem(ACCESS_EXPIRES_AT_KEY);
  window.sessionStorage.removeItem(USER_KEY);
}

async function api<T>(path: string, options: { method?: string; body?: unknown; token?: string } = {}) {
  const response = await fetch(`/api/backend${path}`, {
    method: options.method ?? "GET",
    headers: {
      Accept: "application/json",
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: "no-store",
  });

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  const data = parseJson<T | ApiErrorEnvelope>(text);
  if (!response.ok) throw toAuthError(response.status, data as ApiErrorEnvelope);
  return data as T;
}

function parseJson<T>(text: string) {
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined as T;
  }
}

function toAuthError(status: number, data?: ApiErrorEnvelope) {
  const error = new Error(data?.error?.message || `请求失败（HTTP ${status}），请稍后重试。`) as AuthError;
  error.status = status;
  error.code = data?.error?.code;
  error.requestId = data?.error?.requestId;
  error.retryable = data?.error?.retryable;
  return error;
}


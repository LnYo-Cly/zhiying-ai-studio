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

type ApiOptions = {
  method?: string;
  body?: unknown;
  token?: string;
  auth?: boolean;
  formData?: FormData;
  retryOnUnauthorized?: boolean;
  signal?: AbortSignal;
};

const ACCESS_TOKEN_KEY = "zhiying.accessToken.v1";
const ACCESS_EXPIRES_AT_KEY = "zhiying.accessExpiresAt.v1";
const REFRESH_TOKEN_KEY = "zhiying.refreshToken.v1";
const USER_KEY = "zhiying.user.v1";

let refreshPromise: Promise<AuthSession | null> | null = null;

export async function registerWithEmail(input: { email: string; password: string; displayName?: string }) {
  return api<EmailVerificationSent>("/api/v1/auth/register", { method: "POST", body: input, auth: false });
}

export async function loginWithEmail(input: { email: string; password: string }) {
  const session = await api<AuthSession>("/api/v1/auth/login", { method: "POST", body: input, auth: false });
  saveSession(session);
  return session;
}

export async function verifyEmailToken(token: string) {
  const session = await api<AuthSession>("/api/v1/auth/verify-email", { method: "POST", body: { token }, auth: false });
  saveSession(session);
  return session;
}

export async function refreshSession() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;
  if (!refreshPromise) {
    refreshPromise = api<AuthSession>("/api/v1/auth/refresh", {
      method: "POST",
      body: { refreshToken },
      auth: false,
    })
      .then((session) => {
        saveSession(session);
        return session;
      })
      .catch(() => {
        clearSession();
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function fetchCurrentUser() {
  if (!getAccessToken() && !getRefreshToken()) return null;
  try {
    return await api<AuthUser>("/api/v1/auth/me");
  } catch (error) {
    const status = (error as AuthError).status;
    if (status === 401) clearSession();
    throw error;
  }
}

export async function logout() {
  const token = getAccessToken();
  const refreshToken = getRefreshToken();
  clearSession();
  if (token || refreshToken) {
    await api<void>("/api/v1/auth/logout", {
      method: "POST",
      body: { refreshToken },
      token: token || undefined,
      auth: false,
    }).catch(() => undefined);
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
  // keep a 15s skew so callers refresh slightly early
  if (expiresAt && Date.now() > expiresAt - 15_000) return "";
  return window.sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? "";
}

export function getRefreshToken() {
  if (typeof window === "undefined") return "";
  return window.sessionStorage.getItem(REFRESH_TOKEN_KEY) ?? "";
}

export function isLoggedInLocally() {
  return Boolean(getAccessToken() || getRefreshToken() || getStoredUser());
}

export async function ensureSession() {
  if (getAccessToken()) {
    try {
      return await fetchCurrentUser();
    } catch {
      // fall through to refresh
    }
  }
  if (!getRefreshToken()) return null;
  const session = await refreshSession();
  return session?.user ?? null;
}

export async function api<T>(
  path: string,
  options: ApiOptions = {}
) {
  const auth = options.auth !== false;
  let token = options.token;
  if (auth && !token) {
    token = getAccessToken();
    if (!token && getRefreshToken()) {
      const session = await refreshSession();
      token = session?.accessToken ?? "";
    }
  }

  const response = await rawFetch(path, { ...options, token });
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  const data = parseJson<T | ApiErrorEnvelope>(text);
  if (response.ok) return data as T;

  const unauthorized = response.status === 401;
  const canRetry = unauthorized && options.retryOnUnauthorized !== false && auth && Boolean(getRefreshToken()) && !options.token;
  if (canRetry) {
    const session = await refreshSession();
    if (session?.accessToken) {
      const retry = await rawFetch(path, {
        method: options.method,
        body: options.body,
        formData: options.formData,
        signal: options.signal,
        token: session.accessToken,
      });
      if (retry.status === 204) return undefined as T;
      const retryText = await retry.text();
      const retryData = parseJson<T | ApiErrorEnvelope>(retryText);
      if (retry.ok) return retryData as T;
      throw toAuthError(retry.status, retryData as ApiErrorEnvelope);
    }
  }

  throw toAuthError(response.status, data as ApiErrorEnvelope);
}

async function rawFetch(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
    formData?: FormData;
    signal?: AbortSignal;
  }
) {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  return fetch(`/api/backend${path}`, {
    method: options.method ?? "GET",
    headers,
    body,
    cache: "no-store",
    signal: options.signal,
  });
}

function saveSession(session: AuthSession) {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(ACCESS_TOKEN_KEY, session.accessToken);
  window.sessionStorage.setItem(REFRESH_TOKEN_KEY, session.refreshToken);
  window.sessionStorage.setItem(ACCESS_EXPIRES_AT_KEY, String(Date.now() + session.accessExpiresInSeconds * 1000));
  window.sessionStorage.setItem(USER_KEY, JSON.stringify(session.user));
}

function clearSession() {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  window.sessionStorage.removeItem(ACCESS_EXPIRES_AT_KEY);
  window.sessionStorage.removeItem(USER_KEY);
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

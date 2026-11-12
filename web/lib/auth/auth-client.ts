export type AuthUser = {
  userId: string;
  email: string;
  displayName: string;
  roles: string[];
};

export type AuthSession = {
  accessToken: string;
  tokenType: string;
  accessExpiresInSeconds: number;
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

const USER_KEY = "zhiying.user.v1";
// cookie 架构之前写在 sessionStorage 的 token 键，只供启动迁移 shim 识别后删除。
const LEGACY_TOKEN_KEYS = [
  "zhiying.accessToken.v1",
  "zhiying.accessExpiresAt.v1",
  "zhiying.refreshToken.v1",
];

// access token 只保留在模块内存：刷新页面即丢，由 zhiying_rt cookie 静默 refresh 重建。
let accessToken = "";
let accessExpiresAt = 0;
// refresh 已确认失败（无 cookie / 已吊销）后不再对每个匿名请求重复打 /refresh；
// 登录、验证或 refresh 成功时复位。代价：其它标签页登录后本标签页需刷新页面才感知，
// 与旧 sessionStorage 方案一致。
let refreshKnownDead = false;

let refreshPromise: Promise<AuthSession | null> | null = null;

export async function registerWithEmail(input: { email: string; password: string; displayName?: string }) {
  return api<EmailVerificationSent>("/api/v1/auth/register", { method: "POST", body: input, auth: false });
}

export async function loginWithEmail(input: { email: string; password: string }) {
  const session = await api<AuthSession>("/api/v1/auth/login", { method: "POST", body: input, auth: false });
  saveSession(session);
  return session;
}

/** 密码找回：无论邮箱是否注册都返回同一形状（防枚举）。 */
export async function forgotPassword(input: { email: string }) {
  return api<{ email: string; expiresInSeconds: number }>("/api/v1/auth/forgot-password", { method: "POST", body: input, auth: false });
}

/** 重置密码：token 一次性、30 分钟有效。 */
export async function resetPassword(input: { token: string; newPassword: string }) {
  return api<{ ok: boolean }>("/api/v1/auth/reset-password", { method: "POST", body: input, auth: false });
}

export async function verifyEmailToken(token: string) {
  const session = await api<AuthSession>("/api/v1/auth/verify-email", { method: "POST", body: { token }, auth: false });
  saveSession(session);
  return session;
}

export async function refreshSession() {
  if (!refreshPromise) {
    // 无 Authorization，body 为空 JSON 对象：身份只来自 zhiying_rt cookie（同源自动携带）。
    // 发 {} 而非留空：真实容器对空 body 的 POST 会在 JSON 解析层 400（MockMvc 测不出）。
    refreshPromise = api<AuthSession>("/api/v1/auth/refresh", { method: "POST", body: {}, auth: false })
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
  try {
    return await api<AuthUser>("/api/v1/auth/me");
  } catch (error) {
    if ((error as AuthError).status === 401) clearSession();
    throw error;
  }
}

export async function logout() {
  clearSession();
  // cookie 由服务端清理（sa-token 对 /auth/logout 免登录，cookie 自证）；接口幂等，失败可忽略。
  await api<void>("/api/v1/auth/logout", { method: "POST", body: {}, auth: false }).catch(() => undefined);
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
  // keep a 15s skew so callers refresh slightly early
  if (accessExpiresAt && Date.now() > accessExpiresAt - 15_000) return "";
  return accessToken;
}

export async function ensureSession() {
  if (getAccessToken()) {
    try {
      return await fetchCurrentUser();
    } catch {
      // fall through to refresh
    }
  }
  const session = await refreshSession();
  return session?.user ?? null;
}

export async function api<T>(
  path: string,
  options: ApiOptions = {}
) {
  const response = await authorizedFetch(path, options);
  if (response.status === 204) return undefined as T;
  return parseJson<T>(await response.text()) as T;
}

/** 鉴权后的裸 Response：CSV/二进制下载或需要读响应头时用，调用方自行消费 body。 */
export async function apiRaw(
  path: string,
  options: ApiOptions = {}
): Promise<Response> {
  return authorizedFetch(path, options);
}

/**
 * 带上传进度的 multipart POST。与 `api()` 共用内存 access token、`/api/backend` 前缀、
 * 同源 cookie 凭据、401 后 refreshSession 重试一次、以及 toAuthError 的异常形态；
 * 只有传输层换成 XHR（fetch 不暴露 upload.onprogress）。onProgress 的 fraction 单调到 1。
 */
export async function apiUploadWithProgress<T>(
  path: string,
  formData: FormData,
  onProgress?: (fraction: number) => void,
): Promise<T> {
  // 401 刷新后重试会从 0 重新上传；调用方只应看到单调值，把回退抑制在这一层。
  let highest = 0;
  const report = (fraction: number) => {
    if (fraction <= highest) return;
    highest = fraction;
    onProgress?.(fraction);
  };

  let token = getAccessToken();
  if (!token && !refreshKnownDead) token = (await refreshSession())?.accessToken ?? "";

  const first = await rawXhr<T>(path, formData, token, report);
  if (first.ok) {
    report(1);
    return first.value as T;
  }
  if (first.status !== 401 || !token) throw first.error;

  const session = await refreshSession();
  if (!session?.accessToken) throw first.error;
  const retry = await rawXhr<T>(path, formData, session.accessToken, report);
  if (!retry.ok) throw retry.error;
  report(1);
  return retry.value as T;
}

type XhrResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: number; error: AuthError };

async function rawXhr<T>(
  path: string,
  formData: FormData,
  token: string,
  onProgress?: (fraction: number) => void,
): Promise<XhrResult<T>> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/backend${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Accept", "application/json");
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress?.(Math.min(1, event.loaded / event.total));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ ok: true, value: xhr.status === 204 ? (undefined as T) : parseJson<T>(xhr.responseText) });
        return;
      }
      resolve({ ok: false, status: xhr.status, error: toAuthError(xhr.status, parseJson<ApiErrorEnvelope>(xhr.responseText)) });
    };
    xhr.onerror = () => resolve({ ok: false, status: xhr.status || 0, error: toAuthError(xhr.status || 0) });
    xhr.send(formData);
  });
}

async function authorizedFetch(
  path: string,
  options: ApiOptions = {}
): Promise<Response> {
  const auth = options.auth !== false;
  let token = options.token;
  if (auth && !token) {
    token = getAccessToken();
    if (!token && !refreshKnownDead) {
      const session = await refreshSession();
      token = session?.accessToken ?? "";
    }
  }

  const response = await rawFetch(path, { ...options, token });
  if (response.ok) return response;

  const unauthorized = response.status === 401;
  // 只对"带了 token 仍 401"的请求自愈重试；匿名 401 意味着 refresh 刚失败过，重试无意义。
  const canRetry = unauthorized && options.retryOnUnauthorized !== false && auth && Boolean(token) && !options.token;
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
      if (retry.ok) return retry;
      throw toAuthError(retry.status, parseJson<ApiErrorEnvelope>(await retry.text()));
    }
  }

  throw toAuthError(response.status, parseJson<ApiErrorEnvelope>(await response.text()));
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
    credentials: "include",
    signal: options.signal,
  });
}

function saveSession(session: AuthSession) {
  accessToken = session.accessToken;
  accessExpiresAt = Date.now() + session.accessExpiresInSeconds * 1000;
  refreshKnownDead = false;
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(USER_KEY, JSON.stringify(session.user));
}

function clearSession() {
  accessToken = "";
  accessExpiresAt = 0;
  refreshKnownDead = true;
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(USER_KEY);
}

// phase-2 迁移 shim：启动时发现旧 sessionStorage token 键就静默 refresh 一次
// （cookie 已由 phase-1 后端在登录/验证时写入），随后删除旧键；没有 cookie 的
// 旧会话会被判为未登录，需重新登录。phase 3 删除本段与 LEGACY_TOKEN_KEYS。
if (typeof window !== "undefined" && LEGACY_TOKEN_KEYS.some((key) => window.sessionStorage.getItem(key) !== null)) {
  refreshSession().finally(() => {
    for (const key of LEGACY_TOKEN_KEYS) window.sessionStorage.removeItem(key);
  });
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

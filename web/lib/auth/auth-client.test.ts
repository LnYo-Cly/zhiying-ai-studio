/** @vitest-environment jsdom */

import { afterEach, beforeEach, expect, test, vi } from "vitest";

type Call = {
  path: string;
  method: string;
  body?: unknown;
  headers: Record<string, string>;
  credentials?: RequestCredentials;
};

let calls: Call[];
let router: (call: Call) => Response;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function sessionOf(accessToken: string) {
  return {
    accessToken,
    tokenType: "Bearer",
    accessExpiresInSeconds: 900,
    user: { userId: "u1", email: "creator@example.com", displayName: "创作者", roles: ["user"] },
  };
}

function unauthorized() {
  return json({ error: { code: "unauthorized", message: "no session", retryable: false, requestId: "req_1" } }, 401);
}

// auth-client 的会话态在模块内存里，每个用例用 resetModules + 动态 import 拿全新实例。
function loadAuthClient() {
  return import("./auth-client");
}

beforeEach(() => {
  vi.resetModules();
  calls = [];
  window.sessionStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const request = input instanceof Request ? input : null;
      const url = new URL(request?.url ?? input.toString(), window.location.origin);
      const call: Call = {
        path: url.pathname,
        method: request?.method ?? init?.method ?? "GET",
        body: init?.body !== undefined ? JSON.parse(String(init.body)) : undefined,
        headers: { ...(init?.headers as Record<string, string> | undefined) },
        credentials: init?.credentials,
      };
      calls.push(call);
      return router(call);
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("login stores the access token in memory and only the user in sessionStorage", async () => {
  router = () => json(sessionOf("at_login"));
  const { loginWithEmail, getAccessToken, getStoredUser } = await loadAuthClient();

  const session = await loginWithEmail({ email: "creator@example.com", password: "password123" });

  expect(session.user.userId).toBe("u1");
  expect(getAccessToken()).toBe("at_login");
  expect(getStoredUser()?.email).toBe("creator@example.com");
  expect(window.sessionStorage.getItem("zhiying.accessToken.v1")).toBeNull();
  expect(window.sessionStorage.getItem("zhiying.refreshToken.v1")).toBeNull();
});

test("refreshSession posts the refresh endpoint with empty JSON body and no auth header", async () => {
  router = (call) => (call.path === "/api/backend/api/v1/auth/refresh" ? json(sessionOf("at_new")) : unauthorized());
  const { refreshSession, getAccessToken } = await loadAuthClient();

  const session = await refreshSession();

  expect(session?.accessToken).toBe("at_new");
  expect(getAccessToken()).toBe("at_new");
  const refreshCall = calls.find((call) => call.path === "/api/backend/api/v1/auth/refresh");
  expect(refreshCall?.method).toBe("POST");
  expect(refreshCall?.body).toEqual({});
  expect(refreshCall?.headers.Authorization).toBeUndefined();
  expect(refreshCall?.credentials).toBe("include");
});

test("failed refresh clears the memory token and the user cache", async () => {
  router = (call) => (call.path === "/api/backend/api/v1/auth/login" ? json(sessionOf("at_login")) : unauthorized());
  const auth = await loadAuthClient();
  await auth.loginWithEmail({ email: "creator@example.com", password: "password123" });
  expect(auth.getAccessToken()).toBe("at_login");

  expect(await auth.refreshSession()).toBeNull();
  expect(auth.getAccessToken()).toBe("");
  expect(auth.getStoredUser()).toBeNull();
});

test("api retries with the rotated token after a 401", async () => {
  let projectCalls = 0;
  router = (call) => {
    if (call.path === "/api/backend/api/v1/auth/login") return json(sessionOf("at_stale"));
    if (call.path === "/api/backend/api/v1/auth/refresh") return json(sessionOf("at_rotated"));
    if (call.path === "/api/backend/api/v1/projects") {
      projectCalls += 1;
      return projectCalls === 1 ? unauthorized() : json({ projectId: "prj_1" });
    }
    return unauthorized();
  };
  const { api, loginWithEmail } = await loadAuthClient();
  await loginWithEmail({ email: "creator@example.com", password: "password123" });

  const data = await api<{ projectId: string }>("/api/v1/projects");

  expect(data.projectId).toBe("prj_1");
  const projectRequests = calls.filter((call) => call.path === "/api/backend/api/v1/projects");
  expect(projectRequests).toHaveLength(2);
  expect(projectRequests[0]?.headers.Authorization).toBe("Bearer at_stale");
  expect(projectRequests[1]?.headers.Authorization).toBe("Bearer at_rotated");
});

test("api bootstraps the access token via silent refresh before the first authed call", async () => {
  router = (call) => (call.path === "/api/backend/api/v1/auth/refresh" ? json(sessionOf("at_boot")) : json({ ok: true }));
  const { api, getAccessToken } = await loadAuthClient();
  expect(getAccessToken()).toBe("");

  await api("/api/v1/projects");

  expect(calls.map((call) => call.path)).toEqual([
    "/api/backend/api/v1/auth/refresh",
    "/api/backend/api/v1/projects",
  ]);
  expect(calls[1]?.headers.Authorization).toBe("Bearer at_boot");
});

test("a dead session does not re-trigger refresh on every authed call", async () => {
  router = () => unauthorized();
  const { api, refreshSession } = await loadAuthClient();
  expect(await refreshSession()).toBeNull();
  calls.length = 0;

  await expect(api("/api/v1/projects")).rejects.toMatchObject({ status: 401 });

  expect(calls.map((call) => call.path)).toEqual(["/api/backend/api/v1/projects"]);
});

test("legacy sessionStorage token keys trigger one silent refresh and get removed", async () => {
  window.sessionStorage.setItem("zhiying.accessToken.v1", "legacy_at");
  window.sessionStorage.setItem("zhiying.refreshToken.v1", "legacy_rt");
  router = (call) => (call.path === "/api/backend/api/v1/auth/refresh" ? json(sessionOf("at_migrated")) : unauthorized());

  const { getAccessToken, getStoredUser } = await loadAuthClient();

  // 删旧键在 refresh 完成后的 finally 里，比 token 落内存更晚，以它为准等待。
  await vi.waitFor(() => {
    expect(window.sessionStorage.getItem("zhiying.accessToken.v1")).toBeNull();
    expect(window.sessionStorage.getItem("zhiying.refreshToken.v1")).toBeNull();
  });
  expect(getAccessToken()).toBe("at_migrated");
  expect(getStoredUser()?.email).toBe("creator@example.com");
  expect(calls.filter((call) => call.path === "/api/backend/api/v1/auth/refresh")).toHaveLength(1);
});

test("logout clears local state and posts the cookie-based server logout", async () => {
  router = (call) => {
    if (call.path === "/api/backend/api/v1/auth/login") return json(sessionOf("at_login"));
    if (call.path === "/api/backend/api/v1/auth/logout") return json({});
    return unauthorized();
  };
  const { loginWithEmail, logout, getAccessToken, getStoredUser } = await loadAuthClient();
  await loginWithEmail({ email: "creator@example.com", password: "password123" });

  await logout();

  expect(getAccessToken()).toBe("");
  expect(getStoredUser()).toBeNull();
  const logoutCall = calls.find((call) => call.path === "/api/backend/api/v1/auth/logout");
  expect(logoutCall?.method).toBe("POST");
  expect(logoutCall?.body).toEqual({});
});

/** 可控 XHR：记录每次 open/send 的 Authorization，按序返回 401 → 200，并触发 upload.onprogress。 */
type XhrRecord = { path: string; method: string; authorization?: string; withCredentials: boolean };
function stubUploadXhr(records: XhrRecord[], statuses: number[], responseBodies: string[], progressByAttempt: number[] = [0.25]) {
  let index = 0;
  class FakeUpload { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null = null; }
  class FakeXHR {
    upload = new FakeUpload();
    status = 0;
    responseText = "";
    withCredentials = false;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private headers: Record<string, string> = {};
    private method = "POST";
    private path = "";
    open(method: string, url: string) { const u = new URL(url, window.location.origin); this.method = method; this.path = u.pathname + u.search; }
    setRequestHeader(name: string, value: string) { this.headers[name] = value; }
    send() {
      records.push({ path: this.path, method: this.method, authorization: this.headers.Authorization, withCredentials: this.withCredentials });
      const step = index++;
      const fraction = progressByAttempt[Math.min(step, progressByAttempt.length - 1)];
      this.upload.onprogress?.({ lengthComputable: true, loaded: fraction * 100, total: 100 });
      this.status = statuses[Math.min(step, statuses.length - 1)];
      this.responseText = responseBodies[Math.min(step, responseBodies.length - 1)];
      this.onload?.();
    }
    abort() {}
  }
  vi.stubGlobal("XMLHttpRequest", FakeXHR);
}

test("apiUploadWithProgress 带 token 的上传 401 后刷新一次并重试，进度单调到 1", async () => {
  router = (call) => {
    if (call.path === "/api/backend/api/v1/auth/login") return json(sessionOf("at_stale"));
    if (call.path === "/api/backend/api/v1/auth/refresh") return json(sessionOf("at_rotated"));
    return unauthorized();
  };
  const records: XhrRecord[] = [];
  const seen: number[] = [];
  stubUploadXhr(records, [401, 200], [JSON.stringify({ error: { code: "unauthorized", message: "no session" } }), JSON.stringify({ fileId: "asf_1" })]);
  const { apiUploadWithProgress, loginWithEmail } = await loadAuthClient();
  await loginWithEmail({ email: "creator@example.com", password: "password123" });

  const value = await apiUploadWithProgress<{ fileId: string }>(
    "/api/v1/projects/prj_1/assets/ast_1/files?kind=original",
    new FormData(),
    (f) => seen.push(f),
  );

  expect(value.fileId).toBe("asf_1");
  expect(records).toHaveLength(2);
  expect(records.map((r) => r.authorization)).toEqual(["Bearer at_stale", "Bearer at_rotated"]);
  expect(records.every((r) => r.withCredentials && r.path === "/api/backend/api/v1/projects/prj_1/assets/ast_1/files?kind=original")).toBe(true);
  expect(calls.filter((c) => c.path === "/api/backend/api/v1/auth/refresh")).toHaveLength(1);
  expect(seen.at(-1)).toBe(1);
  for (let i = 1; i < seen.length; i += 1) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
});

test("apiUploadWithProgress 401 刷新重试从 0 重新上传时进度不回退", async () => {
  router = (call) => {
    if (call.path === "/api/backend/api/v1/auth/login") return json(sessionOf("at_stale"));
    if (call.path === "/api/backend/api/v1/auth/refresh") return json(sessionOf("at_rotated"));
    return unauthorized();
  };
  const records: XhrRecord[] = [];
  const seen: number[] = [];
  // 第一次已上传 80%，401 后重试从 10% 重新报；调用方看到的序列不得下降。
  stubUploadXhr(records, [401, 200], [JSON.stringify({ error: { code: "unauthorized", message: "no session" } }), JSON.stringify({ fileId: "asf_1" })], [0.8, 0.1]);
  const { apiUploadWithProgress, loginWithEmail } = await loadAuthClient();
  await loginWithEmail({ email: "creator@example.com", password: "password123" });

  await apiUploadWithProgress<{ fileId: string }>(
    "/api/v1/projects/prj_1/assets/ast_1/files",
    new FormData(),
    (f) => seen.push(f),
  );

  expect(records).toHaveLength(2);
  expect(seen.at(-1)).toBe(1);
  for (let i = 1; i < seen.length; i += 1) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
});

test("apiUploadWithProgress 把非 2xx 转成与 api() 一致的 AuthError 形态", async () => {
  router = (call) => (call.path === "/api/backend/api/v1/auth/login" ? json(sessionOf("at_ok")) : unauthorized());
  const records: XhrRecord[] = [];
  stubUploadXhr(records, [500, 500], [JSON.stringify({ error: { code: "storage_down", message: "存储不可用", retryable: true, requestId: "req_9" } }), ""]);
  const { apiUploadWithProgress, loginWithEmail } = await loadAuthClient();
  await loginWithEmail({ email: "creator@example.com", password: "password123" });

  await expect(apiUploadWithProgress("/api/v1/projects/p/assets/a/files", new FormData(), () => undefined))
    .rejects.toMatchObject({ status: 500, code: "storage_down", requestId: "req_9", retryable: true, message: "存储不可用" });
});

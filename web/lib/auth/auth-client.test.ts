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

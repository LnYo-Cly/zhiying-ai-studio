/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { parseCanvasLaunchParams, type CanvasLaunchParams } from "@/lib/zhiying/launch-params";
import { lastProjectIdKey, writeLastProjectId } from "@/lib/zhiying/canvas-continuation";
import { createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { createDefaultWorldbook } from "@/lib/zhiying/worldbook-model";
import { CreateFlow } from "./create-flow";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

type RecordedRequest = { path: string; method: string };

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});

test("G3：裸 /canvas 命中存活 lastProjectId → 直达项目，不发 POST 也不拉列表", async () => {
  writeLastProjectId("prj_recent_1");
  const requests: RecordedRequest[] = [];
  stubFetch(requests, (path, method) => {
    if (path === "/api/backend/api/v1/projects/prj_recent_1/workspace/revision" && method === "GET") {
      return json({ revision: 3, updatedByName: null });
    }
    if (path === "/api/backend/api/v1/projects/prj_recent_1/workspace" && method === "GET") {
      return json(workspaceDoc("prj_recent_1"));
    }
    return notFound();
  });

  await renderCreateFlow();
  await wait(80);

  expect(new URL(window.location.href).searchParams.get("projectId")).toBe("prj_recent_1");
  expect(requests.some((r) => r.method === "POST" && r.path === "/api/backend/api/v1/projects")).toBe(false);
  expect(requests.some((r) => r.path === "/api/backend/api/v1/portal/summary")).toBe(false);
  expect(container?.querySelector('[aria-label="项目名称"]')).not.toBeNull();
});

test("G3：lastProjectId 已被删除（404）→ 清锚点并展示最近项目列表", async () => {
  writeLastProjectId("prj_gone");
  const requests: RecordedRequest[] = [];
  stubFetch(requests, (path, method) => {
    if (path.endsWith("/workspace/revision")) {
      return json({ error: { code: "project_not_found", message: "gone", retryable: false, requestId: "req_gone" } }, 404);
    }
    if (path === "/api/backend/api/v1/portal/summary") return json(summary([recentProject("prj_a", "项目甲")]));
    if (path === "/api/backend/api/v1/projects/prj_a/workspace" && method === "GET") return json(workspaceDoc("prj_a"));
    return notFound();
  });

  await renderCreateFlow();
  await wait(80);

  // 死锚点已清，列表浮出，不静默建项目。
  expect(window.localStorage.getItem(lastProjectIdKey())).toBeNull();
  expect(requests.some((r) => r.method === "POST" && r.path === "/api/backend/api/v1/projects")).toBe(false);
  const card = Array.from(container?.querySelectorAll("button") ?? []).find((b) => b.textContent?.includes("项目甲"));
  expect(card).toBeTruthy();

  await act(async () => {
    card?.click();
    await flush();
  });
  await wait(30);
  expect(new URL(window.location.href).searchParams.get("projectId")).toBe("prj_a");
  expect(window.localStorage.getItem(lastProjectIdKey())).toBe("prj_a");
});

test("G3：无锚点但最近项目非空 → 展示挑选面而非静默新建", async () => {
  const requests: RecordedRequest[] = [];
  stubFetch(requests, (path) => {
    if (path === "/api/backend/api/v1/portal/summary") {
      return json(summary([recentProject("prj_a", "项目甲"), recentProject("prj_b", "项目乙")]));
    }
    return notFound();
  });

  await renderCreateFlow();
  await wait(80);

  expect(requests.some((r) => r.method === "POST" && r.path === "/api/backend/api/v1/projects")).toBe(false);
  expect(container?.textContent).toContain("项目甲");
  expect(container?.textContent).toContain("项目乙");
  expect(container?.textContent).toContain("新建画布");
});

test("G3：无锚点且最近项目为空 → 自动新建", async () => {
  const requests: RecordedRequest[] = [];
  stubFetch(requests, (path, method) => {
    if (path === "/api/backend/api/v1/portal/summary") return json(summary([]));
    if (path === "/api/backend/api/v1/projects" && method === "POST") {
      return json({ schemaVersion: "project.v1", projectId: "prj_new", title: "未命名项目", status: "active", createdAt: "2026-07-30T00:00:00.000Z", updatedAt: "2026-07-30T00:00:00.000Z" });
    }
    if (path === "/api/backend/api/v1/projects/prj_new/workspace" && method === "GET") return json(workspaceDoc("prj_new"));
    return notFound();
  });

  await renderCreateFlow();
  await wait(80);

  expect(requests.some((r) => r.method === "POST" && r.path === "/api/backend/api/v1/projects")).toBe(true);
  expect(new URL(window.location.href).searchParams.get("projectId")).toBe("prj_new");
  // 刚创建的项目：工作区行尚未落库，首屏不再发注定 404 的 GET（由首次 PUT 惰性创建）。
  expect(requests.some((r) => r.method === "GET" && r.path === "/api/backend/api/v1/projects/prj_new/workspace")).toBe(false);
});

test("G3：?new=1 显式新建 → 跳过存活锚点与列表，直接创建并去掉 new 参数", async () => {
  writeLastProjectId("prj_recent_1");
  window.history.replaceState(null, "", "/canvas?new=1");
  const requests: RecordedRequest[] = [];
  stubFetch(requests, (path, method) => {
    if (path === "/api/backend/api/v1/projects" && method === "POST") {
      return json({ schemaVersion: "project.v1", projectId: "prj_fresh", title: "未命名项目", status: "active", createdAt: "2026-07-30T00:00:00.000Z", updatedAt: "2026-07-30T00:00:00.000Z" });
    }
    if (path === "/api/backend/api/v1/projects/prj_fresh/workspace" && method === "GET") return json(workspaceDoc("prj_fresh"));
    return notFound();
  });

  await renderCreateFlow(parseCanvasLaunchParams({ new: "1" }));
  await wait(80);

  const url = new URL(window.location.href);
  expect(url.searchParams.get("projectId")).toBe("prj_fresh");
  expect(url.searchParams.get("new")).toBeNull();
  expect(requests.some((r) => r.path.includes("prj_recent_1"))).toBe(false);
  expect(requests.some((r) => r.path === "/api/backend/api/v1/portal/summary")).toBe(false);
  expect(requests.some((r) => r.method === "POST" && r.path === "/api/backend/api/v1/projects")).toBe(true);
  expect(requests.some((r) => r.method === "GET" && r.path === "/api/backend/api/v1/projects/prj_fresh/workspace")).toBe(false);
});

test("G3：?projectId= 直开成功后写入 lastProjectId 续接锚点", async () => {
  const requests: RecordedRequest[] = [];
  stubFetch(requests, (path, method) => {
    if (path === "/api/backend/api/v1/projects/prj_direct/workspace" && method === "GET") return json(workspaceDoc("prj_direct"));
    return notFound();
  });

  await renderCreateFlow(parseCanvasLaunchParams({ projectId: "prj_direct" }));
  await wait(80);

  expect(window.localStorage.getItem(lastProjectIdKey())).toBe("prj_direct");
  // 已有项目仍走 GET /workspace：只有「本页刚创建」才跳过，真实 404 不被一律吞掉。
  expect(requests.some((r) => r.method === "GET" && r.path === "/api/backend/api/v1/projects/prj_direct/workspace")).toBe(true);
});

test("prompt 启动不再自动铺开场稿：远端无工作区时落空白画布，标题取自提示词", async () => {
  const requests: RecordedRequest[] = [];
  stubFetch(requests, (path, method) => {
    if (path === "/api/backend/api/v1/projects/prj_prompt_blank/workspace" && method === "GET") {
      return json({ error: { code: "workspace_not_found", message: "missing", retryable: false, requestId: "req_test" } }, 404);
    }
    if (path === "/api/backend/api/v1/projects/prj_prompt_blank/workspace" && method === "PUT") return json(workspaceDoc("prj_prompt_blank"));
    return notFound();
  });

  await renderCreateFlow(parseCanvasLaunchParams({ projectId: "prj_prompt_blank", prompt: "一只雨夜的猫" }));
  await wait(80);

  expect(container?.querySelectorAll("[data-node-card]").length).toBe(0);
  expect(container?.textContent).toContain("从一个节点开始");
  expect((container?.querySelector('[aria-label="项目名称"]') as HTMLInputElement | null)?.value).toBe("一只雨夜的猫");
  // 已存在项目但工作区未保存：GET 仍发出，404 按 workspace_not_found 正常降级为空白画布。
  expect(requests.some((r) => r.method === "GET" && r.path === "/api/backend/api/v1/projects/prj_prompt_blank/workspace")).toBe(true);
});

function stubFetch(requests: RecordedRequest[], respond: (path: string, method: string) => Response) {
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? input.toString(), window.location.origin).pathname;
    const method = request?.method ?? init?.method ?? "GET";
    requests.push({ path, method });
    return respond(path, method);
  }));
}

function summary(recentProjects: unknown[]) {
  return {
    schemaVersion: "1",
    auth: { authenticated: true, loginRequired: false },
    banners: [],
    skills: [],
    categories: [],
    recentProjects,
    works: { items: [], hasMore: false },
    composer: { enabled: true, placeholder: "", maxLength: 500 },
  };
}

function recentProject(id: string, name: string) {
  return { id, name, updatedAt: "2026-07-30T00:00:00.000Z", status: "active" };
}

function workspaceDoc(projectId: string) {
  return {
    schemaVersion: "workspace-document.v1",
    projectId,
    revision: 1,
    workflow: { ...createEmptyWorkflow(), projectId },
    worldbook: createDefaultWorldbook(projectId),
    updatedAt: "2026-07-30T00:00:00.000Z",
  };
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}

function notFound() {
  return json({ error: { code: "not_found", message: "not found", retryable: false, requestId: "req_test" } }, 404);
}

async function renderCreateFlow(launch?: CanvasLaunchParams) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  });
  Object.defineProperty(window, "requestAnimationFrame", { configurable: true, value: (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0) });
  Object.defineProperty(window, "cancelAnimationFrame", { configurable: true, value: window.clearTimeout });
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: () => undefined });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<CreateFlow launch={launch ?? parseCanvasLaunchParams()} />);
    await flush();
  });
}

async function wait(milliseconds: number) {
  await act(async () => {
    await new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    await flush();
  });
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

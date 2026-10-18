/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { parseCanvasLaunchParams } from "@/lib/zhiying/launch-params";
import { createEmptyWorkflow, saveWorkflow } from "@/lib/zhiying/workflow-model";
import { createDefaultWorldbook, saveWorldbook } from "@/lib/zhiying/worldbook-model";
import { CreateFlow } from "./create-flow";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;
const originalScrollTo = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollTo");

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.unstubAllGlobals();
  window.localStorage.clear();
  if (originalScrollTo) {
    Object.defineProperty(HTMLElement.prototype, "scrollTo", originalScrollTo);
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, "scrollTo");
  }
});

test("creates a project and saves the first workspace revision without a doomed workspace GET", async () => {
  const requests: Array<{ path: string; method: string; body?: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? input.toString(), window.location.origin).pathname;
    const method = request?.method ?? init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ path, method, body });

    if (path === "/api/backend/api/v1/portal/summary") return portalSummary();
    if (path === "/api/backend/api/v1/projects" && method === "POST") {
      return json({
        schemaVersion: "project.v1",
        projectId: "prj_canvas_smoke",
        title: "未命名项目",
        status: "active",
        createdAt: "2026-07-30T00:00:00.000Z",
        updatedAt: "2026-07-30T00:00:00.000Z",
      });
    }
    if (path === "/api/backend/api/v1/projects/prj_canvas_smoke/workspace" && method === "GET") {
      return json({ error: { code: "workspace_not_found", message: "not saved", retryable: false, requestId: "req_smoke" } }, 404);
    }
    if (path === "/api/backend/api/v1/projects/prj_canvas_smoke/workspace" && method === "PUT") {
      const workspace = body as { workflow: unknown; worldbook: unknown };
      return json({
        schemaVersion: "workspace-document.v1",
        projectId: "prj_canvas_smoke",
        revision: 1,
        workflow: workspace.workflow,
        worldbook: workspace.worldbook,
        updatedAt: "2026-07-30T00:00:00.000Z",
      });
    }
    return json({ error: { code: "not_found", message: "not found", retryable: false, requestId: "req_smoke" } }, 404);
  }));
  await renderCreateFlow();
  await act(async () => {
    await new Promise((resolve) => window.setTimeout(resolve, 600));
    await flush();
  });

  const save = requests.find((request) => request.method === "PUT" && request.path.endsWith("/workspace"));
  expect(requests.some((request) => request.method === "POST" && request.path === "/api/backend/api/v1/projects")).toBe(true);
  // 刚创建的项目工作区尚未落库（后端 GET 必然 404）：首屏直接以 revision 0 起步，不再发这条请求。
  expect(requests.some((request) => request.method === "GET" && request.path === "/api/backend/api/v1/projects/prj_canvas_smoke/workspace")).toBe(false);
  expect(save?.body).toMatchObject({ schemaVersion: "workspace-document.v1", expectedRevision: 0 });
  expect(container?.querySelector('[aria-label="已保存"]')).not.toBeNull();
});

test("uses an existing remote workspace instead of the local recovery copy", async () => {
  const projectId = "prj_canvas_smoke";
  const localWorkflow = { ...createEmptyWorkflow(), projectId, title: "本地恢复副本" };
  const remoteWorkflow = { ...localWorkflow, title: "远端工作区" };
  const localWorldbook = createDefaultWorldbook(projectId);
  const remoteWorldbook = { ...localWorldbook, tone: "远端语气" };
  const requests: Array<{ path: string; method: string }> = [];
  saveWorkflow(window.localStorage, localWorkflow);
  saveWorldbook(window.localStorage, localWorldbook);
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? input.toString(), window.location.origin).pathname;
    const method = request?.method ?? init?.method ?? "GET";
    requests.push({ path, method });

    if (path === "/api/backend/api/v1/portal/summary") return portalSummary();
    if (path === "/api/backend/api/v1/projects" && method === "POST") return canvasProject();
    if (path.endsWith("/workspace") && method === "GET") {
      return json({ schemaVersion: "workspace-document.v1", projectId, revision: 4, workflow: remoteWorkflow, worldbook: remoteWorldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    }
    return notFound();
  }));

  await renderCreateFlow(projectId);
  await wait(50);

  expect(container?.querySelector<HTMLInputElement>('[aria-label="项目名称"]')?.value).toBe("远端工作区");
  expect(requests.some((request) => request.method === "PUT" && request.path.endsWith("/workspace"))).toBe(false);
  expect(container?.querySelector('[aria-label="已保存"]')).not.toBeNull();
});

test("keeps the status saving until a newer queued edit reaches the server", async () => {
  const requests: Array<{ path: string; method: string; body?: unknown }> = [];
  let resolveFirstSave: (() => void) | undefined;
  let saveCount = 0;
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? input.toString(), window.location.origin).pathname;
    const method = request?.method ?? init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ path, method, body });

    if (path === "/api/backend/api/v1/portal/summary") return portalSummary();
    if (path === "/api/backend/api/v1/projects" && method === "POST") return canvasProject();
    if (path.endsWith("/workspace") && method === "GET") return workspaceMissing();
    if (path.endsWith("/workspace") && method === "PUT") {
      saveCount += 1;
      const workspace = body as { workflow: unknown; worldbook: unknown };
      const response = () => json({ schemaVersion: "workspace-document.v1", projectId: "prj_canvas_smoke", revision: saveCount, workflow: workspace.workflow, worldbook: workspace.worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
      if (saveCount === 1) return new Promise<Response>((resolve) => { resolveFirstSave = () => resolve(response()); });
      return response();
    }
    return notFound();
  }));

  await renderCreateFlow();
  await wait(600);
  expect(resolveFirstSave).toBeTypeOf("function");

  await changeProjectTitle("第二版");
  await act(async () => {
    resolveFirstSave?.();
    await flush();
  });

  expect(container?.querySelector('[aria-label="保存中"]')).not.toBeNull();
  await wait(600);

  const saves = requests.filter((request) => request.method === "PUT" && request.path.endsWith("/workspace"));
  expect(saves).toHaveLength(2);
  expect(saves[1]?.body).toMatchObject({ expectedRevision: 1, workflow: { title: "第二版" } });
  expect(container?.querySelector('[aria-label="已保存"]')).not.toBeNull();
});

test("lets an explicit conflict overwrite resume remote persistence", async () => {
  const requests: Array<{ path: string; method: string; body?: unknown }> = [];
  let firstWorkspace: { workflow: unknown; worldbook: unknown } | undefined;
  let saveCount = 0;
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? input.toString(), window.location.origin).pathname;
    const method = request?.method ?? init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ path, method, body });

    if (path === "/api/backend/api/v1/portal/summary") return portalSummary();
    if (path === "/api/backend/api/v1/projects" && method === "POST") return canvasProject();
    if (path.endsWith("/workspace") && method === "GET") {
      if (!firstWorkspace) return workspaceMissing();
      return json({ schemaVersion: "workspace-document.v1", projectId: "prj_canvas_smoke", revision: 2, workflow: firstWorkspace.workflow, worldbook: firstWorkspace.worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    }
    if (path.endsWith("/workspace") && method === "PUT") {
      saveCount += 1;
      const workspace = body as { workflow: unknown; worldbook: unknown };
      if (saveCount === 1) {
        firstWorkspace = workspace;
        return json({ error: { code: "workspace_conflict", message: "conflict", retryable: true, requestId: "req_conflict" } }, 409);
      }
      return json({ schemaVersion: "workspace-document.v1", projectId: "prj_canvas_smoke", revision: 3, workflow: workspace.workflow, worldbook: workspace.worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    }
    return notFound();
  }));

  await renderCreateFlow("prj_canvas_smoke");
  await wait(600);

  const overwrite = findButton("保留当前并覆盖远端");
  await act(async () => {
    overwrite.click();
    await flush();
  });
  await wait(50);

  const saves = requests.filter((request) => request.method === "PUT" && request.path.endsWith("/workspace"));
  expect(saves).toHaveLength(2);
  expect(saves[1]?.body).toMatchObject({ expectedRevision: 2 });
  expect(container?.querySelector('[aria-label="已保存"]')).not.toBeNull();
});

// W5 加载竞态回归：初次加载 pass 内，协作 diff 桥(setWorkflowSynced)用过期 stateRef 作为函数式
// 更新的基线，把刚装配好的本地恢复副本覆盖回种子文档（远端 GET 尚未返回）。断言在未修复基线上
// 失败。挂起 GET 期间的用户编辑是另一场景，见下一条用例。
test("keeps the loaded recovery copy through the initial load pass", async () => {
  const projectId = "prj_canvas_smoke";
  const localWorkflow = { ...createEmptyWorkflow(), projectId, title: "本地恢复副本" };
  const remoteWorkflow = { ...localWorkflow, title: "远端工作区" };
  const localWorldbook = createDefaultWorldbook(projectId);
  const remoteWorldbook = { ...localWorldbook, tone: "远端语气" };
  let resolveRemoteLoad: (() => void) | undefined;
  saveWorkflow(window.localStorage, localWorkflow);
  saveWorldbook(window.localStorage, localWorldbook);
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? input.toString(), window.location.origin).pathname;
    const method = request?.method ?? init?.method ?? "GET";
    if (path === "/api/backend/api/v1/portal/summary") return portalSummary();
    if (path === "/api/backend/api/v1/projects" && method === "POST") return canvasProject();
    if (path.endsWith("/workspace") && method === "GET") {
      return new Promise<Response>((resolve) => {
        resolveRemoteLoad = () => resolve(json({ schemaVersion: "workspace-document.v1", projectId, revision: 4, workflow: remoteWorkflow, worldbook: remoteWorldbook, updatedAt: "2026-07-30T00:00:00.000Z" }));
      });
    }
    return notFound();
  }));

  await renderCreateFlow(projectId);
  await wait(150);
  expect(resolveRemoteLoad).toBeTypeOf("function");
  expect(container?.querySelector<HTMLInputElement>('[aria-label="项目名称"]')?.value).toBe("本地恢复副本");

  // 本用例不含加载窗口内的编辑：解开挂起的 GET，远端文档应正常接管（编辑窗口见下一条）。
  await act(async () => {
    resolveRemoteLoad?.();
    await flush();
  });
});

// G2 回归：远端 GET 挂起期间用户已编辑，返回后不得静默覆盖本地编辑，也不得静默覆盖远端；
// 走既有冲突选择（加载远端 / 保留当前并覆盖远端）。修复前这里标题会被远端文档替换。
test("keeps an edit made while the initial remote load is pending", async () => {
  const projectId = "prj_canvas_smoke";
  const localWorkflow = { ...createEmptyWorkflow(), projectId, title: "本地恢复副本" };
  const remoteWorkflow = { ...localWorkflow, title: "远端工作区" };
  const localWorldbook = createDefaultWorldbook(projectId);
  const remoteWorldbook = { ...localWorldbook, tone: "远端语气" };
  const requests: Array<{ path: string; method: string; body?: unknown }> = [];
  let resolveRemoteLoad: (() => void) | undefined;
  let remoteLoaded = false;
  saveWorkflow(window.localStorage, localWorkflow);
  saveWorldbook(window.localStorage, localWorldbook);
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? input.toString(), window.location.origin).pathname;
    const method = request?.method ?? init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ path, method, body });
    if (path === "/api/backend/api/v1/portal/summary") return portalSummary();
    if (path === "/api/backend/api/v1/projects" && method === "POST") return canvasProject();
    if (path.endsWith("/workspace") && method === "GET") {
      const remoteDocument = () => json({ schemaVersion: "workspace-document.v1", projectId, revision: 4, workflow: remoteWorkflow, worldbook: remoteWorldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
      if (remoteLoaded) return remoteDocument();
      return new Promise<Response>((resolve) => { resolveRemoteLoad = () => { remoteLoaded = true; resolve(remoteDocument()); }; });
    }
    if (path.endsWith("/workspace") && method === "PUT") {
      const workspace = body as { workflow: unknown; worldbook: unknown };
      return json({ schemaVersion: "workspace-document.v1", projectId, revision: 5, workflow: workspace.workflow, worldbook: workspace.worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    }
    return notFound();
  }));

  await renderCreateFlow(projectId);
  await wait(150);
  expect(resolveRemoteLoad).toBeTypeOf("function");
  await changeProjectTitle("加载期间编辑");

  await act(async () => {
    resolveRemoteLoad?.();
    await flush();
  });
  await wait(50);

  expect(container?.querySelector<HTMLInputElement>('[aria-label="项目名称"]')?.value).toBe("加载期间编辑");
  expect(findButton("加载远端版本")).toBeDefined();
  expect(requests.some((request) => request.method === "PUT")).toBe(false);

  const overwrite = findButton("保留当前并覆盖远端");
  await act(async () => {
    overwrite.click();
    await flush();
  });
  await wait(50);

  const saves = requests.filter((request) => request.method === "PUT" && request.path.endsWith("/workspace"));
  expect(saves).toHaveLength(1);
  expect(saves[0]?.body).toMatchObject({ expectedRevision: 4, workflow: { title: "加载期间编辑" } });
  expect(container?.querySelector('[aria-label="已保存"]')).not.toBeNull();
});

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}

// 裸 /canvas 续接流程会先拉最近项目列表；空列表 → 走回原有的自动新建路径。
function portalSummary() {
  return json({
    schemaVersion: "1",
    auth: { authenticated: true, loginRequired: false },
    banners: [],
    skills: [],
    categories: [],
    recentProjects: [],
    works: { items: [], hasMore: false },
    composer: { enabled: true, placeholder: "", maxLength: 500 },
  });
}

function canvasProject() {
  return json({
    schemaVersion: "project.v1",
    projectId: "prj_canvas_smoke",
    title: "未命名项目",
    status: "active",
    createdAt: "2026-07-30T00:00:00.000Z",
    updatedAt: "2026-07-30T00:00:00.000Z",
  });
}

function workspaceMissing() {
  return json({ error: { code: "workspace_not_found", message: "not saved", retryable: false, requestId: "req_smoke" } }, 404);
}

function notFound() {
  return json({ error: { code: "not_found", message: "not found", retryable: false, requestId: "req_smoke" } }, 404);
}

async function renderCreateFlow(projectId?: string) {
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
    root?.render(<CreateFlow launch={parseCanvasLaunchParams(projectId ? { projectId } : {})} />);
    await flush();
  });
}

async function changeProjectTitle(value: string) {
  const input = container?.querySelector<HTMLInputElement>('[aria-label="项目名称"]');
  expect(input).not.toBeNull();
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setValue?.call(input, value);
    input?.dispatchEvent(new Event("input", { bubbles: true }));
    input?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await flush();
  });
}

function findButton(text: string) {
  const button = Array.from(container?.querySelectorAll("button") ?? []).find((candidate) => candidate.textContent === text);
  expect(button).toBeDefined();
  return button!;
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

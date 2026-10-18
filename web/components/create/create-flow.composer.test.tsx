/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { parseCanvasLaunchParams } from "@/lib/zhiying/launch-params";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { createDefaultWorldbook } from "@/lib/zhiying/worldbook-model";
import { CreateFlow } from "./create-flow";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

test("selecting a content text node selects it and shows the composer dialog", async () => {
  // LibTV §11.9: only an *empty* text node raises its Composer on click.
  // A text node that already has body content stays in its content-state
  // preview (no Composer) so the user can read the text without the prompt
  // panel getting in the way. Edit actions still reach the inline editor via
  // double-click.
  const projectId = "prj_composer_content";
  const inserted = addWorkflowNode({ ...createEmptyWorkflow(), projectId }, "text", { x: 200, y: 200 });
  assert.ok(inserted.nodeId);
  const withContent: typeof inserted.workflow = {
    ...inserted.workflow,
    nodes: inserted.workflow.nodes.map((node) => node.id === inserted.nodeId
      ? { ...node, content: { kind: "text", body: "雨夜天台上的机器人\n列表项", document: { type: "doc", content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "雨夜天台上的机器人" }] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "列表项" }] }] }] },
      ] } } }
      : node),
  };
  const worldbook = createDefaultWorldbook(projectId);

  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? input.toString(), window.location.origin).pathname;
    const method = request?.method ?? init?.method ?? "GET";
    if (path === "/api/backend/api/v1/portal/summary") return json(portalSummary());
    if (path === "/api/backend/api/v1/projects" && method === "POST") return json(project(projectId));
    if (path.endsWith("/workspace") && method === "GET") return json({ schemaVersion: "workspace-document.v1", projectId, revision: 1, workflow: withContent, worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    if (path.endsWith("/workspace") && method === "PUT") {
      const body = JSON.parse(String(init?.body)) as { workflow: unknown; worldbook: unknown };
      return json({ schemaVersion: "workspace-document.v1", projectId, revision: 2, workflow: body.workflow, worldbook: body.worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    }
    return json({ error: { code: "not_found", message: "not found", retryable: false, requestId: "composer-content" } }, 404);
  }));

  await renderCreateFlow(projectId);
  await wait(80);

  const nodeCard = container?.querySelector<HTMLElement>(`[data-node-card][data-node-id="${inserted.nodeId}"]`);
  expect(nodeCard).not.toBeNull();
  await act(async () => {
    nodeCard?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
  });

  // Content text node click selects and opens the composer DIALOG (dec_3FDF62EE5B9398C7615C2F1766).
  // Selection is observable via the article's data-selected attribute; the dialog
  // portals to body so composer queries use document, not container.
  expect(document?.querySelector(`[data-node-composer-dialog][data-node-id="${inserted.nodeId}"]`)).not.toBeNull();
  expect(document?.querySelector(`[data-node-local-composer][data-node-id="${inserted.nodeId}"]`)).not.toBeNull();

  // 头条是悬停触发（页面级）：选中 alone 不出条，hover 后才出现。
  expect(container?.querySelector(`[data-text-content-toolbar]`)).toBeNull();
  await act(async () => {
    nodeCard?.dispatchEvent(new Event("pointerover", { bubbles: true }));
    await flush();
  });
  expect(container?.querySelector(`[data-text-content-toolbar]`)).not.toBeNull();
  expect(container?.querySelector(`[data-text-content-toolbar] [aria-label="下载内容"]`)).not.toBeNull();
  expect(container?.querySelector(`[data-rich-text-preview] h1`)).not.toBeNull();
  expect(container?.querySelector(`[data-rich-text-preview] ul li`)).not.toBeNull();
  const articleAfterClick = container?.querySelector<HTMLElement>(`[data-node-card][data-node-id="${inserted.nodeId}"] article`);
  expect(articleAfterClick?.getAttribute("data-selected")).toBe("true");

  // Double-click still enters the inline editor (toolbar + transparent TipTap surface).
  const article = container?.querySelector<HTMLElement>(`[data-node-card][data-node-id="${inserted.nodeId}"] article`);
  await act(async () => {
    article?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await flush();
  });
  await wait(120);
  expect(container?.querySelector("[data-rich-text-toolbar]")).not.toBeNull();
  expect(container?.querySelector("[data-rich-text-inline-editor]")).not.toBeNull();
  const inlineInput = container?.querySelector<HTMLElement>("[data-rich-text-inline-editor] [contenteditable='true']");
  expect(inlineInput).not.toBeNull();
  expect(document.activeElement).toBe(inlineInput);

  // A content-node expansion returns to the selected/read-only preview.
  const contentExpand = container?.querySelector<HTMLButtonElement>(`[data-rich-text-toolbar] button[aria-label="展开编辑"]`);
  expect(contentExpand).toBeTruthy();
  await act(async () => {
    contentExpand?.click();
    await flush();
  });
  // 展开层 portal 到 body，不在画布 container 内。
  expect(document.querySelector("[data-slot=\"dialog-content\"]")).not.toBeNull();
  const contentClose = document.querySelector<HTMLButtonElement>('[data-slot="dialog-close"]');
  await act(async () => {
    contentClose?.click();
    await flush();
  });
  expect(container?.querySelector("[data-rich-text-toolbar]")).toBeNull();
  expect(container?.querySelector("[data-text-content-toolbar]")).not.toBeNull();
});

test("selecting an empty text node shows the composer; selecting a content text node only selects; double-click opens the inline editor", async () => {
  // LibTV §11.9 state machine (supersedes F-J4QWX2BQ):
  //   - click empty text node → Composer shows
  //   - click content text node → only selects (Composer stays hidden)
  //   - double-click text node → enters the node-inline TipTap editor (no Dialog)
  //   - expand button inside the inline toolbar opens the fixed overlay; closing
  //     the overlay restores the selected node's current visible state.
  const projectId = "prj_composer_smoke";
  const added = addWorkflowNode({ ...createEmptyWorkflow(), projectId }, "text", { x: 120, y: 160 });
  assert.ok(added.nodeId);
  const worldbook = createDefaultWorldbook(projectId);

  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? input.toString(), window.location.origin).pathname;
    const method = request?.method ?? init?.method ?? "GET";
    if (path === "/api/backend/api/v1/portal/summary") return json(portalSummary());
    if (path === "/api/backend/api/v1/projects" && method === "POST") return json(project(projectId));
    if (path.endsWith("/workspace") && method === "GET") return json({ schemaVersion: "workspace-document.v1", projectId, revision: 1, workflow: added.workflow, worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    if (path.endsWith("/workspace") && method === "PUT") {
      const body = JSON.parse(String(init?.body)) as { workflow: unknown; worldbook: unknown };
      return json({ schemaVersion: "workspace-document.v1", projectId, revision: 2, workflow: body.workflow, worldbook: body.worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    }
    return json({ error: { code: "not_found", message: "not found", retryable: false, requestId: "composer-smoke" } }, 404);
  }));

  await renderCreateFlow(projectId);
  await wait(80);

  const nodeCard = container?.querySelector<HTMLElement>(`[data-node-card][data-node-id="${added.nodeId}"]`);
  expect(nodeCard).not.toBeNull();
  await act(async () => {
    nodeCard?.click();
    await flush();
  });

  // §11.9: clicking an *empty* text node now shows its Composer (previously
  // this was a no-op). The Composer carries the node id on its root element.
  expect(document?.querySelector(`[data-node-local-composer][data-node-id="${added.nodeId}"]`)).not.toBeNull();

  // The empty text node exposes a 文生视频 try-action. Triggering it creates a
  // downstream video node + edge, and the new video node auto-shows its Composer.
  const createVideoBtn = Array.from(container?.querySelectorAll<HTMLButtonElement>(`[data-node-card][data-node-id="${added.nodeId}"] button`) ?? [])
    .find((button) => button.textContent?.includes("文生视频"));
  expect(createVideoBtn).toBeTruthy();
  await act(async () => {
    createVideoBtn?.click();
    await flush();
  });
  expect(container?.querySelectorAll("[data-workflow-edge]")).toHaveLength(1);
  expect(document?.querySelector("[data-node-local-composer]")).not.toBeNull();

  // Double-clicking the text node's body opens the inline TipTap editor — no
  // Dialog shell. The editor is marked with `data-rich-text-inline-editor` and
  // the floating toolbar with `data-rich-text-toolbar`. TipTap initialises
  // asynchronously inside `useEditor`, so we wait a tick for the toolbar to
  // mount before asserting.
  const article = container?.querySelector<HTMLElement>(`[data-node-card][data-node-id="${added.nodeId}"] article`);
  expect(article).not.toBeNull();
  await act(async () => {
    article?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await flush();
  });
  await wait(150);
  // TipTap's useEditor returns null on the first render, so the editor mounts
  // asynchronously; the wait above lets that effect flush before we assert.
  expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull();
  expect(container?.querySelector("[data-rich-text-toolbar]")).not.toBeNull();
  expect(container?.querySelector("[data-rich-text-inline-editor]")).not.toBeNull();

  // Expand button inside the inline toolbar opens the fixed overlay (Dialog).
  const expandBtn = container?.querySelector<HTMLButtonElement>(`[data-rich-text-toolbar] button[aria-label="展开编辑"]`);
  expect(expandBtn).toBeTruthy();
  await act(async () => {
    expandBtn?.click();
    await flush();
  });
  expect(document.querySelector('[data-slot="dialog-content"]')).not.toBeNull();
  // Inline-origin expansion returns to the soft-empty node view.
  const closeDialog = document.querySelector<HTMLButtonElement>('[data-slot="dialog-close"]');
  await act(async () => {
    closeDialog?.click();
    await flush();
  });
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(container?.querySelector("[data-rich-text-toolbar]")).toBeNull();
  expect(document?.querySelector("[data-node-local-composer]")).toBeNull();
});

test("selecting a generating text node keeps the composer hidden and shows node progress", async () => {
  const projectId = "prj_composer_generating";
  const added = addWorkflowNode({ ...createEmptyWorkflow(), projectId }, "text", { x: 120, y: 160 });
  assert.ok(added.nodeId);
  // 带 submissionId 才是合法的「进行中」节点——无 submissionId 的 generating 在
  // 载入时被生成恢复钩判为孤儿并转 error（T1 中断恢复语义），composer 会照常打开。
  const workflow = {
    ...added.workflow,
    nodes: added.workflow.nodes.map((node) => node.id === added.nodeId ? { ...node, status: "generating" as const, content: { kind: "text" as const, body: "", submissionId: "sub_test" } } : node),
  };
  const worldbook = createDefaultWorldbook(projectId);

  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? input.toString(), window.location.origin).pathname;
    const method = request?.method ?? init?.method ?? "GET";
    if (path === "/api/backend/api/v1/portal/summary") return json(portalSummary());
    if (path === "/api/backend/api/v1/projects" && method === "POST") return json(project(projectId));
    if (path.endsWith("/workspace") && method === "GET") return json({ schemaVersion: "workspace-document.v1", projectId, revision: 1, workflow, worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    if (path.endsWith("/workspace") && method === "PUT") {
      const body = JSON.parse(String(init?.body)) as { workflow: unknown; worldbook: unknown };
      return json({ schemaVersion: "workspace-document.v1", projectId, revision: 2, workflow: body.workflow, worldbook: body.worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    }
    return json({ error: { code: "not_found", message: "not found", retryable: false, requestId: "composer-generating" } }, 404);
  }));

  await renderCreateFlow(projectId);
  await wait(80);
  const nodeCard = container?.querySelector<HTMLElement>(`[data-node-card][data-node-id="${added.nodeId}"]`);
  expect(nodeCard).not.toBeNull();
  await act(async () => {
    nodeCard?.click();
    await flush();
  });

  expect(container?.querySelector(`[data-node-local-composer][data-node-id="${added.nodeId}"]`)).toBeNull();
  expect(nodeCard?.textContent).toContain("生成中");
});

test("expanding the empty Composer opens its own overlay and returns to the Composer", async () => {
  const projectId = "prj_composer_expand";
  const added = addWorkflowNode({ ...createEmptyWorkflow(), projectId }, "text", { x: 120, y: 160 });
  assert.ok(added.nodeId);
  const worldbook = createDefaultWorldbook(projectId);

  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? input.toString(), window.location.origin).pathname;
    const method = request?.method ?? init?.method ?? "GET";
    if (path === "/api/backend/api/v1/portal/summary") return json(portalSummary());
    if (path === "/api/backend/api/v1/projects" && method === "POST") return json(project(projectId));
    if (path.endsWith("/workspace") && method === "GET") return json({ schemaVersion: "workspace-document.v1", projectId, revision: 1, workflow: added.workflow, worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    if (path.endsWith("/workspace") && method === "PUT") {
      const body = JSON.parse(String(init?.body)) as { workflow: unknown; worldbook: unknown };
      return json({ schemaVersion: "workspace-document.v1", projectId, revision: 2, workflow: body.workflow, worldbook: body.worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    }
    return json({ error: { code: "not_found", message: "not found", retryable: false, requestId: "composer-expand" } }, 404);
  }));

  await renderCreateFlow(projectId);
  await wait(80);
  const nodeCard = container?.querySelector<HTMLElement>(`[data-node-card][data-node-id="${added.nodeId}"]`);
  expect(nodeCard).not.toBeNull();
  await act(async () => {
    nodeCard?.click();
    await flush();
  });

  const composerExpandBtn = document?.querySelector<HTMLButtonElement>(`[data-node-local-composer][data-node-id="${added.nodeId}"] [aria-label="展开编辑"]`);
  expect(composerExpandBtn).toBeTruthy();
  await act(async () => {
    composerExpandBtn?.click();
    await flush();
  });
  // 展开层是第二层 dialog（用自己的 resize 柄定位，不与节点 dialog 混淆）。
  expect(document.querySelector("[data-composer-resize-handle]")).not.toBeNull();

  const closeDialog = document.querySelector<HTMLButtonElement>('[data-slot="dialog-content"]:not([data-node-composer-dialog]) [data-slot="dialog-close"]');
  await act(async () => {
    closeDialog?.click();
    await flush();
  });
  await wait(120);
  expect(document.querySelector("[data-composer-resize-handle]")).toBeNull();
  expect(document?.querySelector(`[data-node-local-composer][data-node-id="${added.nodeId}"]`)).not.toBeNull();
  expect(container?.querySelector("[data-rich-text-toolbar]")).toBeNull();
});

// 裸 /canvas 续接流程先拉最近项目列表；空列表 → 走回原有的自动新建路径。
function portalSummary() {
  return {
    schemaVersion: "1",
    auth: { authenticated: true, loginRequired: false },
    banners: [],
    skills: [],
    categories: [],
    recentProjects: [],
    works: { items: [], hasMore: false },
    composer: { enabled: true, placeholder: "", maxLength: 500 },
  };
}

function project(projectId: string) {
  return {
    schemaVersion: "project.v1",
    projectId,
    title: "Composer smoke",
    status: "active",
    createdAt: "2026-07-30T00:00:00.000Z",
    updatedAt: "2026-07-30T00:00:00.000Z",
  };
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}

async function renderCreateFlow(projectId: string) {
  Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) });
  Object.defineProperty(window, "requestAnimationFrame", { configurable: true, value: (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0) });
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: () => undefined });
  // Polyfill: jsdom doesn't implement getClientRects on Text nodes.
  // ProseMirror's DOMObserver calls it asynchronously after focus (via
  // scrollToSelection), causing an uncaught TypeError. We add the method
  // to the real text-node prototype (obtained from a live document node)
  // and to Element/Range as a safety net, returning a zero-size rect so
  // the internal scroll becomes a no-op.
  const noopRect = { top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) };
  const noopRects = [noopRect];
  const textProto = Object.getPrototypeOf(document.createTextNode(""));
  for (const proto of [textProto, Element.prototype, Range.prototype]) {
    if (!(proto as { getClientRects?: unknown }).getClientRects) {
      Object.defineProperty(proto, "getClientRects", { configurable: true, writable: true, value: () => noopRects });
    }
    if (!(proto as { getBoundingClientRect?: unknown }).getBoundingClientRect) {
      Object.defineProperty(proto, "getBoundingClientRect", { configurable: true, writable: true, value: () => noopRect });
    }
  }
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<CreateFlow launch={parseCanvasLaunchParams({ projectId })} />);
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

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

test("selecting a text node uses the local composer and double-click focuses Agent", async () => {
  const projectId = "prj_composer_smoke";
  const added = addWorkflowNode({ ...createEmptyWorkflow(), projectId }, "text", { x: 120, y: 160 });
  assert.ok(added.nodeId);
  const worldbook = createDefaultWorldbook(projectId);

  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? input.toString(), window.location.origin).pathname;
    const method = request?.method ?? init?.method ?? "GET";
    if (path === "/api/backend/api/v1/projects" && method === "POST") return json(project(projectId));
    if (path.endsWith("/workspace") && method === "GET") return json({ schemaVersion: "workspace-document.v1", projectId, revision: 1, workflow: added.workflow, worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    if (path.endsWith("/workspace") && method === "PUT") {
      const body = JSON.parse(String(init?.body)) as { workflow: unknown; worldbook: unknown };
      return json({ schemaVersion: "workspace-document.v1", projectId, revision: 2, workflow: body.workflow, worldbook: body.worldbook, updatedAt: "2026-07-30T00:00:00.000Z" });
    }
    return json({ error: { code: "not_found", message: "not found", retryable: false, requestId: "composer-smoke" } }, 404);
  }));

  await renderCreateFlow();
  await wait(80);

  const nodeCard = container?.querySelector<HTMLElement>(`[data-node-card][data-node-id="${added.nodeId}"]`);
  expect(nodeCard).not.toBeNull();
  await act(async () => {
    nodeCard?.click();
    await flush();
  });
  expect(container?.querySelector(`[data-node-local-composer][data-node-id="${added.nodeId}"]`)).not.toBeNull();
  expect(container?.querySelector('[aria-label="关闭面板"]')).toBeNull();

  const generateVideo = container?.querySelector<HTMLButtonElement>('[data-node-local-composer] button[title="生成视频"]');
  expect(generateVideo).not.toBeNull();
  await act(async () => {
    generateVideo?.click();
    await flush();
  });
  const videoComposer = container?.querySelector<HTMLElement>('[data-node-local-composer]');
  expect(videoComposer?.getAttribute("data-node-id")).not.toBe(added.nodeId);
  expect(videoComposer?.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe("");
  expect(container?.querySelectorAll("[data-workflow-edge]")).toHaveLength(1);

  await act(async () => {
    nodeCard?.click();
    await flush();
  });
  const handwrite = container?.querySelector<HTMLButtonElement>('[data-node-local-composer] button[title="手写"]');
  expect(handwrite).not.toBeNull();
  await act(async () => {
    handwrite?.click();
    await flush();
  });
  expect(container?.querySelector('[role="dialog"]')).not.toBeNull();

  const closeDialog = container?.querySelector<HTMLButtonElement>('[aria-label="关闭富文本编辑器"]');
  await act(async () => {
    closeDialog?.click();
    nodeCard?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await flush();
  });
  expect(document.activeElement?.getAttribute("name")).toBe("agent-prompt");
  expect(container?.querySelector('[aria-label="关闭面板"]')).toBeNull();
});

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

async function renderCreateFlow() {
  Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) });
  Object.defineProperty(window, "requestAnimationFrame", { configurable: true, value: (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0) });
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: () => undefined });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<CreateFlow launch={parseCanvasLaunchParams()} />);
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

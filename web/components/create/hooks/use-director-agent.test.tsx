/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { useDirectorAgent } from "./use-director-agent";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const postToIframe = vi.fn();
const iframeRef = { current: { contentWindow: { postMessage: postToIframe } } } as never;

const openSession = vi.fn(async (_opts: { workspaceId: string; title: string; modelId?: string }) => ({ id: "session-1" }));
const sendMessage = vi.fn(async (_sessionId: string, _body: { text: string }) => ({
  message: { id: "msg-1" },
  run: { id: "run-1" },
  streamUrl: "/api/v1/studio/agent/runs/run-1/events",
}));
const subscribeRunEvents = vi.fn();
const closeSubscription = vi.fn();
let sseOptions: { onEvent: (event: unknown) => void; onFailed?: (error: { code: string; message: string }) => void } | null = null;

vi.mock("@/lib/zhiying/studio-agent/client", () => ({
  openSession: (...args: Parameters<typeof openSession>) => openSession(...args),
  sendMessage: (...args: Parameters<typeof sendMessage>) => sendMessage(...args),
}));

vi.mock("@/lib/zhiying/studio-agent/sse-client", () => ({
  subscribeRunEvents: (...args: Parameters<typeof subscribeRunEvents>) => subscribeRunEvents(...args),
}));

vi.mock("@/lib/auth/auth-client", () => ({
  getAccessToken: () => "token",
  ensureSession: async () => undefined,
  // entitlement 旗标全开（推广期默认），走通 director_box_enabled 门。
  api: async () => ({
    entitlements: { byok_enabled: true, transcription_enabled: true, director_box_enabled: true },
  }),
}));

let container: HTMLDivElement | null = null;
let root: Root | null = null;
let exposed: ReturnType<typeof useDirectorAgent> | null = null;

function Harness() {
  const hook = useDirectorAgent({ iframeRef });
  exposed = hook;
  return null;
}

function extensionMessages(type: string) {
  return postToIframe.mock.calls
    .map((call) => call[0])
    .filter((message) => message?.type === type);
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  subscribeRunEvents.mockImplementation((options) => {
    sseOptions = options;
    return { close: closeSubscription };
  });
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  exposed = null;
  sseOptions = null;
  vi.clearAllMocks();
});

async function mount() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<Harness />);
  });
}

test("runs the full agent chain: snapshot → agent → ops.apply → agent-result", async () => {
  await mount();

  await act(async () => {
    exposed!.handleAgentRequest({ text: "加一个特写镜头", selectionContext: { selectedObjectId: "obj_1" } });
  });

  // 1) project.get 快照请求已发出
  const projectRequests = extensionMessages("storyai:director-desk:request");
  expect(projectRequests).toHaveLength(1);
  const snapshotRequestId = projectRequests[0].payload.requestId;

  await act(async () => {
    exposed!.handleExtensionResponse({
      requestId: snapshotRequestId,
      action: "project.get",
      ok: true,
      data: {
        project: {
          activeCameraId: "cam_1",
          objects: [{ id: "obj_1", name: "主角", kind: "character" }],
          cameras: [{ id: "cam_1", name: "主镜头", fov: 50 }],
          assets: [],
        },
      },
    });
  });
  await flush();

  // 2) studio-agent session + message（场景上下文进 prompt）
  expect(openSession).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: "local-canvas" }));
  expect(sendMessage).toHaveBeenCalledWith("session-1", expect.objectContaining({
    text: expect.stringContaining('"selectedObjectId":"obj_1"'),
  }));
  expect(sendMessage.mock.calls[0]?.[1].text).toContain('"cam_1"');
  expect(subscribeRunEvents).toHaveBeenCalledWith(expect.objectContaining({
    url: "/api/backend/api/v1/studio/agent/runs/run-1/events",
  }));

  // 3) agent 文本输出结构化 ops → 触发 ops.apply
  await act(async () => {
    sseOptions!.onEvent({ type: "assistant.delta", payload: { text: '{"ops":[{"type":"addCamera","camera":{"name":"特写"}}]}' } });
    sseOptions!.onEvent({ type: "run.succeeded", payload: {} });
  });
  await flush();

  const applyRequest = extensionMessages("storyai:director-desk:request")
    .find((message) => message.payload.action === "ops.apply");
  expect(applyRequest).toBeDefined();
  expect(applyRequest.payload.options.ops).toEqual([{ type: "addCamera", camera: { name: "特写" } }]);

  await act(async () => {
    exposed!.handleExtensionResponse({
      requestId: applyRequest.payload.requestId,
      action: "ops.apply",
      ok: true,
      data: { applied: 1 },
    });
  });
  await flush();

  // 4) 执行结果回执 iframe
  const results = extensionMessages("storyai:director-desk-agent-result");
  expect(results).toHaveLength(1);
  expect(results[0].payload).toEqual({ ok: true, text: "已应用 1 个场景操作", applied: 1, errors: [] });
});

test("returns an error receipt when agent output cannot be parsed", async () => {
  await mount();

  await act(async () => {
    exposed!.handleAgentRequest({ text: "随便改改" });
  });
  const requestId = extensionMessages("storyai:director-desk:request")[0].payload.requestId;
  await act(async () => {
    exposed!.handleExtensionResponse({ requestId, action: "project.get", ok: true, data: { project: {} } });
  });
  await flush();

  await act(async () => {
    sseOptions!.onEvent({ type: "assistant.message", payload: { text: "我不知道怎么做" } });
    sseOptions!.onEvent({ type: "run.succeeded", payload: {} });
  });
  await flush();

  const results = extensionMessages("storyai:director-desk-agent-result");
  expect(results).toHaveLength(1);
  expect(results[0].payload.ok).toBe(false);
  expect(results[0].payload.applied).toBe(0);
});

test("returns the indexed executor issues when ops.apply is rejected", async () => {
  await mount();

  await act(async () => {
    exposed!.handleAgentRequest({ text: "删镜头" });
  });
  const requestId = extensionMessages("storyai:director-desk:request")[0].payload.requestId;
  await act(async () => {
    exposed!.handleExtensionResponse({ requestId, action: "project.get", ok: true, data: { project: {} } });
  });
  await flush();

  await act(async () => {
    sseOptions!.onEvent({ type: "assistant.delta", payload: { text: '{"ops":[{"type":"removeCamera","id":"ghost"}]}' } });
    sseOptions!.onEvent({ type: "run.succeeded", payload: {} });
  });
  await flush();

  const applyRequest = extensionMessages("storyai:director-desk:request")
    .find((message) => message.payload.action === "ops.apply")!;
  await act(async () => {
    exposed!.handleExtensionResponse({
      requestId: applyRequest.payload.requestId,
      action: "ops.apply",
      ok: false,
      error: { code: "invalid-ops", message: "removeCamera 镜头不存在", issues: [{ index: 0, message: "removeCamera 镜头不存在：ghost" }] },
    });
  });
  await flush();

  const results = extensionMessages("storyai:director-desk-agent-result");
  expect(results[0].payload).toEqual({
    ok: false,
    text: "removeCamera 镜头不存在",
    applied: 0,
    errors: [{ index: 0, message: "removeCamera 镜头不存在：ghost" }],
  });
});

test("reports agent run failures as error receipts", async () => {
  await mount();

  await act(async () => {
    exposed!.handleAgentRequest({ text: "删镜头" });
  });
  const requestId = extensionMessages("storyai:director-desk:request")[0].payload.requestId;
  await act(async () => {
    exposed!.handleExtensionResponse({ requestId, action: "project.get", ok: true, data: { project: {} } });
  });
  await flush();

  await act(async () => {
    sseOptions!.onEvent({ type: "run.failed", payload: { code: "model_error", message: "模型服务不可用" } });
  });
  await flush();

  const results = extensionMessages("storyai:director-desk-agent-result");
  expect(results[0].payload).toMatchObject({ ok: false, applied: 0 });
  expect(results[0].payload.text).toContain("模型服务不可用");
});

/** @vitest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import { createSeedWorkflow, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { createDefaultWorldbook } from "@/lib/zhiying/worldbook-model";
import { useAgentWorkspace, type AgentWorkspace } from "./use-agent-workspace";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let rejectDelivery: (error: Error) => void = () => undefined;
const api = vi.hoisted(() => ({
  deliverApproval: vi.fn(),
  listModels: vi.fn(async () => []),
  listSessions: vi.fn(async () => []),
  listMessages: vi.fn(async () => []),
  listPendingAskUser: vi.fn(async () => []),
  listPendingApprovals: vi.fn(async () => []),
  listPendingAsync: vi.fn(async () => null),
  getOpenRun: vi.fn(async () => null),
  archiveSession: vi.fn(async () => ({})),
}));

vi.mock("@/lib/zhiying/studio-agent/client", () => api);

const preview: AgentOperationPreview = {
  id: "preview-1",
  text: "加一个场景",
  status: "pending",
  createdAt: "2026-11-05T00:00:00.000Z",
  waitId: "wait-1",
  toolName: "workspace_propose_ops",
  operations: [],
};

const initialWorkflow = createSeedWorkflow("delivery guard");
const initialWorldbook = createDefaultWorldbook(initialWorkflow.projectId);
const banners: string[] = [];
let root: Root | null = null;
let container: HTMLDivElement | null = null;
let hook: AgentWorkspace | null = null;
let pendingDelivery: Promise<void> | null = null;

function Harness() {
  const [workflow, setWorkflow] = useState(initialWorkflow);
  const [worldbook, setWorldbook] = useState(initialWorldbook);
  const [selectedNodeId, setSelectedNodeId] = useState<WorkflowNodeId | null>(null);
  hook = useAgentWorkspace({
    initialPrompt: "",
    initialSessionId: "session-1",
    seedWorkflow: initialWorkflow,
    workflow,
    worldbook,
    selectedNodeId,
    setWorkflow,
    setWorldbook,
    setBanner: (value) => banners.push(value),
    scrollNodesIntoView: () => undefined,
    readString: (value) => (typeof value === "string" ? value : undefined),
    setSelectedNodeId,
  });
  return null;
}

beforeEach(async () => {
  vi.clearAllMocks();
  banners.length = 0;
  hook = null;
  pendingDelivery = null;
  api.deliverApproval.mockImplementation(() => new Promise((_resolve, reject) => { rejectDelivery = reject; }));
  container = document.createElement("div");
  root = createRoot(container);
  await act(async () => root!.render(<Harness />));
  await act(async () => hook!.setAgentPreview(preview));
});

afterEach(async () => {
  if (pendingDelivery) await act(async () => { rejectDelivery(new Error("结束测试")); await pendingDelivery; });
  act(() => root?.unmount());
  root = null;
  container = null;
});

test("投递在飞时切换会话：保持原会话并给出 banner", async () => {
  await act(async () => { pendingDelivery = hook!.applyAgentPreview(); });
  expect(api.deliverApproval).toHaveBeenCalledTimes(1);

  await act(async () => { await hook!.handleSelectSession("session-2"); });

  expect(hook!.studioSessionId).toBe("session-1");
  expect(api.listMessages).not.toHaveBeenCalledWith("session-2");
  expect(banners.at(-1)).toContain("无法切换会话");
});

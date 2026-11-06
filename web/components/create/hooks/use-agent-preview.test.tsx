/** @vitest-environment jsdom */

import { act, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";
import { createSeedWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import { createDefaultWorldbook } from "@/lib/zhiying/worldbook-model";
import { useAgentPreview } from "./use-agent-preview";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let rejectDelivery: (error: Error) => void = () => undefined;
vi.mock("@/lib/zhiying/studio-agent/client", () => ({
  deliverApproval: () => new Promise((_resolve, reject) => { rejectDelivery = reject; }),
}));

const preview: AgentOperationPreview = {
  id: "preview-1",
  text: "加一个场景",
  status: "pending",
  createdAt: "2026-10-23T00:00:00.000Z",
  waitId: "wait-1",
  toolName: "workspace_propose_ops",
  operations: [{ id: "op-1", kind: "add-node", nodeKind: "scene", title: "加场景", summary: "", confirmRequired: false }],
};

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let hook: ReturnType<typeof useAgentPreview> | null = null;
let state: { workflow: WorkflowDocument; snapshots: WorkspaceSnapshot[]; setWorkflow: Dispatch<SetStateAction<WorkflowDocument>> };
const banners: string[] = [];
const initialWorkflow = createSeedWorkflow("rollback guard");

function Harness() {
  const [workflow, setWorkflow] = useState(initialWorkflow);
  const [worldbook, setWorldbook] = useState(() => createDefaultWorldbook(initialWorkflow.projectId));
  const [agentPreview, setAgentPreview] = useState<AgentOperationPreview | null>(preview);
  const [agentSnapshots, setAgentSnapshots] = useState<WorkspaceSnapshot[]>([]);
  state = { workflow, snapshots: agentSnapshots, setWorkflow };
  hook = useAgentPreview({
    workflow, worldbook, agentPreview, setAgentPreview,
    selectedNodeId: null, setSelectedNodeId: () => undefined,
    studioSessionId: "session-1",
    permissionMode: "request_approval", setPermissionMode: () => undefined,
    agentSnapshots, setAgentSnapshots, setWorkflow, setWorldbook,
    setAgentMessages: () => undefined,
    setBanner: (value) => banners.push(value),
    setHighlightedNodeIds: () => undefined,
    scrollNodesIntoView: () => undefined,
    readString: (value) => (typeof value === "string" ? value : ""),
    startRunStream: () => undefined,
    previewBusy: false,
    setPreviewBusy: () => undefined,
  });
  return null;
}

beforeEach(async () => {
  banners.length = 0;
  container = document.createElement("div");
  root = createRoot(container);
  await act(async () => root!.render(<Harness />));
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container = null;
});

async function approveThenFail(editDuringAwait?: (workflow: WorkflowDocument) => WorkflowDocument) {
  let pending: Promise<void> = Promise.resolve();
  await act(async () => { pending = hook!.applyAgentPreview(); });
  expect(state.workflow.nodes.length).toBe(initialWorkflow.nodes.length + 1);
  if (editDuringAwait) await act(async () => state.setWorkflow(editDuringAwait));
  await act(async () => { rejectDelivery(new Error("网络错误")); await pending; });
}

test("投递失败且 await 期间无改动：画布回滚到审批前", async () => {
  await approveThenFail();
  expect(state.workflow.nodes.map((node) => node.id)).toEqual(initialWorkflow.nodes.map((node) => node.id));
  expect(state.snapshots).toHaveLength(0);
  expect(banners.at(-1)).toBe("批准投递失败：网络错误");
});

test("投递失败但 await 期间用户改了画布：保留画布并提示", async () => {
  let edited: WorkflowDocument | null = null;
  await approveThenFail((workflow) => (edited = { ...workflow, nodes: workflow.nodes.slice(1) }));
  expect(state.workflow).toBe(edited);
  expect(state.snapshots).toHaveLength(1);
  expect(banners.at(-1)).toContain("已保留当前画布");
});

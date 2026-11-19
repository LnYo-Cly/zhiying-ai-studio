/** @vitest-environment jsdom */

import { act, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { ProjectActionPolicy, ProjectRole } from "@/lib/zhiying/project-members-api";
import type { WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";
import { createSeedWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import { createDefaultWorldbook } from "@/lib/zhiying/worldbook-model";
import { useAgentPreview } from "./use-agent-preview";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let rejectDelivery: (error: Error) => void = () => undefined;
vi.mock("@/lib/zhiying/studio-agent/client", () => ({
  deliverApproval: () => new Promise((_resolve, reject) => { rejectDelivery = reject; }),
}));

const allowAllPolicy: ProjectActionPolicy = { editorCanApproveAgent: true, editorCanGenerateVideo: true };
let collabRole: ProjectRole | null = null;
let collabPolicy: ProjectActionPolicy = allowAllPolicy;
let collabPermissionMode: "auto" | "request_approval" = "request_approval";
vi.mock("./use-collab-role", () => ({
  useCollabRole: () => ({ role: collabRole, policy: collabPolicy, reload: () => undefined }),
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
    permissionMode: collabPermissionMode, setPermissionMode: () => undefined,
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

beforeEach(() => {
  banners.length = 0;
  collabRole = null;
  collabPolicy = allowAllPolicy;
  collabPermissionMode = "request_approval";
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container = null;
});

/** 角色/策略在挂载时读取，所以每个用例先设状态再 mount。 */
async function mount() {
  container = document.createElement("div");
  root = createRoot(container);
  await act(async () => root!.render(<Harness />));
}

async function approveThenFail(editDuringAwait?: (workflow: WorkflowDocument) => WorkflowDocument) {
  let pending: Promise<void> = Promise.resolve();
  await act(async () => { pending = hook!.applyAgentPreview(); });
  expect(state.workflow.nodes.length).toBe(initialWorkflow.nodes.length + 1);
  if (editDuringAwait) await act(async () => state.setWorkflow(editDuringAwait));
  await act(async () => { rejectDelivery(new Error("网络错误")); await pending; });
}

test("投递失败且 await 期间无改动：画布回滚到审批前", async () => {
  await mount();
  await approveThenFail();
  expect(state.workflow.nodes.map((node) => node.id)).toEqual(initialWorkflow.nodes.map((node) => node.id));
  expect(state.snapshots).toHaveLength(0);
  expect(banners.at(-1)).toBe("批准投递失败：网络错误");
});

test("投递失败但 await 期间用户改了画布：保留画布并提示", async () => {
  await mount();
  let edited: WorkflowDocument | null = null;
  await approveThenFail((workflow) => (edited = { ...workflow, nodes: workflow.nodes.slice(1) }));
  expect(state.workflow).toBe(edited);
  expect(state.snapshots).toHaveLength(1);
  expect(banners.at(-1)).toContain("已保留当前画布");
});

// ---------- C3：项目级高成本动作策略 ----------

const restrictedPolicy: ProjectActionPolicy = { editorCanApproveAgent: false, editorCanGenerateVideo: true };

test("受限 editor 点批准：不落画布、不投递，只给明确提示", async () => {
  collabRole = "editor";
  collabPolicy = restrictedPolicy;
  await mount();

  await act(async () => { await hook!.applyAgentPreview(); });

  expect(state.workflow.nodes.map((node) => node.id)).toEqual(initialWorkflow.nodes.map((node) => node.id));
  expect(state.snapshots).toHaveLength(0);
  expect(banners.at(-1)).toContain("限制了协作者批准 Agent 操作");
});

test("受限 editor 的 auto 模式不会静默自动批准", async () => {
  collabRole = "editor";
  collabPolicy = restrictedPolicy;
  collabPermissionMode = "auto";
  await mount();

  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });

  expect(state.workflow.nodes.map((node) => node.id)).toEqual(initialWorkflow.nodes.map((node) => node.id));
  expect(state.snapshots).toHaveLength(0);
});

test("owner 不受策略限制，批准仍照常落画布", async () => {
  collabRole = "owner";
  collabPolicy = restrictedPolicy;
  await mount();

  let pending: Promise<void> = Promise.resolve();
  await act(async () => { pending = hook!.applyAgentPreview(); });

  expect(state.workflow.nodes.length).toBe(initialWorkflow.nodes.length + 1);
  await act(async () => { rejectDelivery(new Error("网络错误")); await pending; });
});

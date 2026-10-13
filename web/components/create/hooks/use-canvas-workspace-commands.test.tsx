/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import { emptyAssetLibrary } from "@/lib/zhiying/library-asset-api";
import type { CanvasLaunchParams } from "@/lib/zhiying/launch-params";
import { useCanvasWorkspaceSetup, type CanvasWorkspaceSetup } from "./use-canvas-workspace-setup";
import { useCanvasWorkspaceCommands, type CanvasWorkspaceCommands } from "./use-canvas-workspace-commands";
import type { CanvasWorkspaceRuntime } from "./use-canvas-workspace-runtime";
import type { AgentWorkspace } from "./use-agent-workspace";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
});

function makeWorkflowWithEdge() {
  let workflow = createEmptyWorkflow();
  const source = addWorkflowNode(workflow, "text", { x: 120, y: 120 });
  workflow = source.workflow;
  const target = addWorkflowNode(workflow, "image", { x: 520, y: 120 });
  workflow = target.workflow;
  const connected = connectWorkflowNodes(workflow, source.nodeId!, target.nodeId!);
  return { workflow: connected.workflow, sourceId: source.nodeId!, targetId: target.nodeId! };
}

const BASE_LAUNCH: CanvasLaunchParams = {
  prompt: "",
  flow: null,
  model: "auto",
  ratio: "9:16",
  duration: "auto",
  projectId: null,
  sessionId: null,
  hasPrompt: false,
  readOnly: false,
  forceNew: false,
  share: null,
  localFixture: null,
};

/**
 * 装配真实 useCanvasWorkspaceSetup + 最小 runtime/agent 桩——displayedEdges /
 * displayedConnectionPreview 的过滤语义在 commands 层，需要真 setup 才有
 * hideEdges/connectionPreview 的完整状态链。
 */
function mountCommands(seedWorkflow: WorkflowDocument) {
  let current: { setup: CanvasWorkspaceSetup; commands: CanvasWorkspaceCommands } | null = null;

  function Harness() {
    const setup = useCanvasWorkspaceSetup({ ...BASE_LAUNCH, localFixture: seedWorkflow });
    const runtime = { assetLibrary: emptyAssetLibrary(""), closeRichTextEdit: vi.fn() } as unknown as CanvasWorkspaceRuntime;
    const agent = { modelCatalog: [], setAgentFocusToken: vi.fn() } as unknown as AgentWorkspace;
    const commands = useCanvasWorkspaceCommands(setup, runtime, agent);
    current = { setup, commands };
    return null;
  }

  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness />));
  return { setup: () => current!.setup, commands: () => current!.commands };
}

test("隐藏连线过滤既有边、不动数据，但拖线预览被豁免", () => {
  const fixture = makeWorkflowWithEdge();
  const env = mountCommands(fixture.workflow);

  expect(env.commands().visibleEdges).toHaveLength(1);
  expect(env.commands().displayedEdges).toHaveLength(1);

  act(() => env.setup().setHideEdges(true));
  expect(env.commands().displayedEdges).toEqual([]); // 视觉过滤
  expect(env.commands().visibleEdges).toHaveLength(1); // 连线数据不动

  // 拖线中的 draft 预览不受开关影响——正在连线的人必须看见自己的线。
  const preview = { nodeId: fixture.sourceId, side: "output" as const, x: 40, y: 50 };
  act(() => env.setup().setConnectionPreview(preview));
  expect(env.commands().displayedConnectionPreview).toEqual(preview);

  act(() => env.setup().setHideEdges(false));
  expect(env.commands().displayedEdges).toHaveLength(1); // 关掉开关边全部回来
});

test("隐藏连线开关态入 localStorage，下次进入保持", () => {
  const fixture = makeWorkflowWithEdge();
  const env = mountCommands(fixture.workflow);

  act(() => env.setup().setHideEdges(true));
  const saved = JSON.parse(window.localStorage.getItem("zhiying.canvas.ui")!) as { hideEdges?: boolean };
  expect(saved.hideEdges).toBe(true);

  // 重新挂载（等价下次进入）：偏好恢复，边默认被隐藏。
  act(() => root!.unmount());
  const remounted = mountCommands(fixture.workflow);
  expect(remounted.setup().hideEdges).toBe(true);
  expect(remounted.commands().displayedEdges).toEqual([]);
});

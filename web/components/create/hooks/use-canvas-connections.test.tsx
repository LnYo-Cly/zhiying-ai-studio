/** @vitest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { useCanvasConnections } from "./use-canvas-connections";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
});

function makeWorkflow() {
  let workflow = createEmptyWorkflow();
  const firstSource = addWorkflowNode(workflow, "text", { x: 120, y: 120 });
  workflow = firstSource.workflow;
  const replacementSource = addWorkflowNode(workflow, "text", { x: 120, y: 360 });
  workflow = replacementSource.workflow;
  const target = addWorkflowNode(workflow, "image", { x: 520, y: 120 });
  workflow = target.workflow;
  const connected = connectWorkflowNodes(workflow, firstSource.nodeId!, target.nodeId!);
  return {
    workflow: connected.workflow,
    firstSourceId: firstSource.nodeId!,
    replacementSourceId: replacementSource.nodeId!,
    targetId: target.nodeId!,
    edgeId: connected.edgeId!,
  };
}

test("边重连通过 replaceEdgeId 删除旧边并创建新边", () => {
  const fixture = makeWorkflow();
  let current: ReturnType<typeof useCanvasConnections> | null = null;
  let latestWorkflow: WorkflowDocument = fixture.workflow;
  const pushCanvasSnapshot = vi.fn();

  function Harness({ initialWorkflow }: { initialWorkflow: WorkflowDocument }) {
    const [workflow, setWorkflow] = useState(initialWorkflow);
    latestWorkflow = workflow;
    const [, setSelectedNodeId] = useState<WorkflowNodeId | null>(null);
    const [, setSelectedEdgeId] = useState<`edge_${string}` | null>(null);
    const [, setMenuOpen] = useState(false);
    const [, setComposerNodeId] = useState<WorkflowNodeId | null>(null);
    current = useCanvasConnections({
      workflow,
      setWorkflow,
      setSelectedNodeId,
      setSelectedEdgeId,
      setMenuOpen,
      setComposerNodeId,
      pushCanvasSnapshot,
      setBanner: vi.fn(),
      getNodeTitle: (_workflow, nodeId) => nodeId,
      toCanvasPoint: (x, y) => ({ x, y }),
      scrollNodesIntoView: vi.fn(),
    });
    return null;
  }

  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness initialWorkflow={fixture.workflow} />));

  act(() => current!.beginEdgeReconnect(fixture.edgeId));
  expect(current!.connectionDraft).toEqual({
    nodeId: fixture.targetId,
    side: "input",
    replaceEdgeId: fixture.edgeId,
  });

  act(() => current!.handlePortClick(fixture.replacementSourceId, "output"));
  const edges = latestWorkflow.edges;
  expect(current!.connectionDraft).toBeNull();
  expect(pushCanvasSnapshot).toHaveBeenCalledTimes(1);
  expect(edges).toHaveLength(1);
  expect(edges[0]?.id).not.toBe(fixture.edgeId);
  expect(edges[0]?.source.nodeId).toBe(fixture.replacementSourceId);
  expect(edges[0]?.target.nodeId).toBe(fixture.targetId);
});

test("重连的普通端口点击不会在完成后重新开启草稿", () => {
  const fixture = makeWorkflow();
  let current: ReturnType<typeof useCanvasConnections> | null = null;
  let latestWorkflow: WorkflowDocument = fixture.workflow;
  let outputPort: HTMLButtonElement | null = null;

  function Harness({ initialWorkflow }: { initialWorkflow: WorkflowDocument }) {
    const [workflow, setWorkflow] = useState(initialWorkflow);
    latestWorkflow = workflow;
    const [, setSelectedNodeId] = useState<WorkflowNodeId | null>(null);
    const [, setSelectedEdgeId] = useState<`edge_${string}` | null>(null);
    const [, setMenuOpen] = useState(false);
    const [, setComposerNodeId] = useState<WorkflowNodeId | null>(null);
    current = useCanvasConnections({
      workflow,
      setWorkflow,
      setSelectedNodeId,
      setSelectedEdgeId,
      setMenuOpen,
      setComposerNodeId,
      pushCanvasSnapshot: vi.fn(),
      setBanner: vi.fn(),
      getNodeTitle: (_workflow, nodeId) => nodeId,
      toCanvasPoint: (x, y) => ({ x, y }),
      scrollNodesIntoView: vi.fn(),
    });
    return <button ref={(node) => { outputPort = node; }} data-workflow-port data-node-id={fixture.replacementSourceId} data-port-side="output" onPointerDown={(event) => current?.handlePortPointerDown(fixture.replacementSourceId, "output", event)} onClick={() => current?.handlePortClick(fixture.replacementSourceId, "output")} />;
  }

  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness initialWorkflow={fixture.workflow} />));
  act(() => current!.beginEdgeReconnect(fixture.edgeId));

  const previousElementFromPoint = document.elementFromPoint;
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => outputPort });
  try {
    act(() => outputPort!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 10, clientY: 10 })));
    act(() => window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, button: 0, clientX: 10, clientY: 10 })));
    act(() => outputPort!.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0, clientX: 10, clientY: 10 })));
  } finally {
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: previousElementFromPoint });
  }

  expect(current!.connectionDraft).toBeNull();
  expect(latestWorkflow.edges).toHaveLength(1);
  expect(latestWorkflow.edges[0]?.source.nodeId).toBe(fixture.replacementSourceId);
});

test("快速连接创建的指令节点立即打开 Composer", () => {
  let workflow = createEmptyWorkflow();
  const source = addWorkflowNode(workflow, "text", { x: 120, y: 120 });
  workflow = source.workflow;

  let current: ReturnType<typeof useCanvasConnections> | null = null;
  let latestWorkflow = workflow;
  let composerNodeId: WorkflowNodeId | null = null;

  function Harness({ initialWorkflow }: { initialWorkflow: WorkflowDocument }) {
    const [currentWorkflow, setWorkflow] = useState(initialWorkflow);
    latestWorkflow = currentWorkflow;
    const [, setSelectedNodeId] = useState<WorkflowNodeId | null>(null);
    const [, setSelectedEdgeId] = useState<`edge_${string}` | null>(null);
    const [, setMenuOpen] = useState(false);
    const [composer, setComposer] = useState<WorkflowNodeId | null>(null);
    composerNodeId = composer;
    current = useCanvasConnections({
      workflow: currentWorkflow,
      setWorkflow,
      setSelectedNodeId,
      setSelectedEdgeId,
      setMenuOpen,
      setComposerNodeId: setComposer,
      pushCanvasSnapshot: vi.fn(),
      setBanner: vi.fn(),
      getNodeTitle: (_workflow, nodeId) => nodeId,
      toCanvasPoint: (x, y) => ({ x, y }),
      scrollNodesIntoView: vi.fn(),
    });
    return null;
  }

  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness initialWorkflow={workflow} />));

  for (const kind of ["director", "smart-clip", "comfyui"] as const) {
    act(() => current!.setQuickConnect({ anchorNodeId: source.nodeId!, anchorSide: "output", position: { x: 520, y: 120 } }));
    act(() => current!.handleQuickConnectPick(kind));
    const inserted = latestWorkflow.nodes.at(-1);
    expect(inserted?.kind).toBe(kind);
    expect(composerNodeId).toBe(inserted?.id);
  }
});

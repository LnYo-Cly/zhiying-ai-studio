/** @vitest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { buildPreviewCurve, getPortPoint } from "../canvas/canvas-utils";
import { useCanvasConnections } from "./use-canvas-connections";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
  vi.restoreAllMocks();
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

  for (const kind of ["director", "smart-clip", "image"] as const) {
    act(() => current!.setQuickConnect({ anchorNodeId: source.nodeId!, anchorSide: "output", position: { x: 520, y: 120 } }));
    act(() => current!.handleQuickConnectPick(kind));
    const inserted = latestWorkflow.nodes.at(-1);
    expect(inserted?.kind).toBe(kind);
    expect(composerNodeId).toBe(inserted?.id);
  }
});

test("拖到空白打开快连面板后，预览线锚定释放点而不是继续跟随鼠标", () => {
  let workflow = createEmptyWorkflow();
  const source = addWorkflowNode(workflow, "text", { x: 120, y: 120 });
  workflow = source.workflow;
  const sourceId = source.nodeId!;

  let current: ReturnType<typeof useCanvasConnections> | null = null;
  let port: HTMLButtonElement | null = null;
  let frame: FrameRequestCallback | null = null;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    frame = callback;
    return 1;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

  // 与 canvas-stage-node-layer 的 PreviewLine 同构：固定端是端口，自由端是 preview 坐标。
  function Preview({ preview }: { preview: ReturnType<typeof useCanvasConnections>["connectionPreview"] }) {
    const node = preview ? workflow.nodes.find((item) => item.id === preview.nodeId) : undefined;
    if (!preview || !node) return null;
    return (
      <svg>
        <path data-connection-preview-path d={buildPreviewCurve(getPortPoint(node, preview.side), preview, preview.side)} />
        <circle data-connection-preview-dot cx={preview.x} cy={preview.y} />
      </svg>
    );
  }

  function Harness({ initialWorkflow }: { initialWorkflow: WorkflowDocument }) {
    const [currentWorkflow, setWorkflow] = useState(initialWorkflow);
    const [, setSelectedNodeId] = useState<WorkflowNodeId | null>(null);
    const [, setSelectedEdgeId] = useState<`edge_${string}` | null>(null);
    const [, setMenuOpen] = useState(false);
    const [, setComposerNodeId] = useState<WorkflowNodeId | null>(null);
    current = useCanvasConnections({
      workflow: currentWorkflow,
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
    return (
      <>
        <button
          ref={(node) => { port = node; }}
          data-workflow-port
          data-node-id={sourceId}
          data-port-side="output"
          onPointerDown={(event) => current?.handlePortPointerDown(sourceId, "output", event)}
        />
        <Preview preview={current.connectionPreview} />
      </>
    );
  }

  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness initialWorkflow={workflow} />));

  const previewPath = () => document.querySelector("[data-connection-preview-path]")!;
  const previewDot = () => document.querySelector("[data-connection-preview-dot]")!;
  const previousElementFromPoint = document.elementFromPoint;
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => null });
  try {
    // 1) 端口按下越过阈值：拖拽期间预览线跟随指针（正常行为，必须保留）。
    act(() => port!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 10, clientY: 10 })));
    act(() => window.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 40, clientY: 40 })));
    expect(current!.connectionDraft).toEqual({ nodeId: sourceId, side: "output" });
    act(() => window.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 60, clientY: 50 })));
    act(() => frame?.(0));
    expect(previewPath().getAttribute("d")).toMatch(/ 60 50$/);

    // 2) 空白释放：快连面板打开，预览线保留并锚定在释放点。
    act(() => window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, button: 0, clientX: 200, clientY: 200 })));
    expect(current!.connectionDraft).toBeNull();
    expect(current!.quickConnect).toMatchObject({ anchorNodeId: sourceId, anchorSide: "output", position: { x: 200, y: 200 } });
    expect(current!.connectionPreview).toMatchObject({ nodeId: sourceId, side: "output", x: 200, y: 200 });
    expect(previewPath().getAttribute("d")).toMatch(/ 200 200$/);

    // 3) 面板打开后移动鼠标：预览线仍锚定释放点（回归：此前 effect 重挂 pointermove，线一路跟随鼠标）。
    act(() => window.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 320, clientY: 260 })));
    act(() => frame?.(0));
    expect(previewPath().getAttribute("d")).toMatch(/ 200 200$/);
    expect(previewDot().getAttribute("cx")).toBe("200");
    expect(previewDot().getAttribute("cy")).toBe("200");

    // 4) 从面板选一个节点：预览线清理，不残留。
    act(() => current!.handleQuickConnectPick("image"));
    expect(current!.connectionPreview).toBeNull();
    expect(document.querySelector("[data-connection-preview-path]")).toBeNull();
  } finally {
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: previousElementFromPoint });
  }
});

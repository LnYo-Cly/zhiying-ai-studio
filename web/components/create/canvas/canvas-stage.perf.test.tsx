/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import { buildEdgeIndex, buildNodeIndex, getWorkflowNodeEdges, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { updateDragDom } from "../hooks/use-canvas-gestures";
import { genThousandNodeWorkflow } from "./canvas-perf-fixture";
import { CanvasStage } from "./canvas-stage";
import { WorkflowEdgeLayer } from "./workflow-edge-layer";
// 千节点性能插桩：节点卡换成 memo 计数 stub——断言 memo 链（L0）与裁剪（L1）。
// stub 必须 memo：真实卡片的 memo 边界正是被测对象，裸函数 stub 会虚报重渲。
vi.mock("./workflow-node-card", async () => {
  const { memo, createElement } = await import("react");
  let renders = 0;
  const WorkflowNodeCard = memo((props: { node: { id: string } }) => {
    renders += 1;
    return createElement("div", { "data-node-card": true, "data-node-id": props.node.id });
  });
  return { WorkflowNodeCard, __cardRenderCount: () => renders };
});
// 边层渲染计数：buildCurve 只在层函数体执行时被调用（每边一次）。
vi.mock("./canvas-utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./canvas-utils")>();
  return { ...actual, buildCurve: vi.fn(actual.buildCurve) };
});
import * as WorkflowNodeCardModule from "./workflow-node-card";
import { buildCurve } from "./canvas-utils";
const __cardRenderCount = () => (WorkflowNodeCardModule as unknown as { __cardRenderCount: () => number }).__cardRenderCount();

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// jsdom 无 ResizeObserver 也无布局：stub 出可手动触发的 observe 回调，
// 再对真实渲染出的 viewport div defineProperty 尺寸，驱动 Stage 的测量路径。
const roFires: Array<() => void> = [];
vi.stubGlobal("ResizeObserver", class {
  constructor(cb: ResizeObserverCallback) {
    roFires.push(() => cb([], {} as ResizeObserver));
  }
  observe() {}
  disconnect() {}
  unobserve() {}
});

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];
function render(node: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  hosts.push({ host, root });
  return host;
}
afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

const noop = () => {};

function measureViewport(width: number, height: number, viewport: HTMLDivElement | null) {
  assert.ok(viewport, "viewport div 应已由 React 挂到 ref");
  Object.defineProperty(viewport, "clientWidth", { configurable: true, value: width });
  Object.defineProperty(viewport, "clientHeight", { configurable: true, value: height });
  act(() => { for (const fire of roFires) fire(); });
}

function makeStageProps(workflowNodes: WorkflowNode[], edges: ReturnType<typeof genThousandNodeWorkflow>["edges"], extra: Record<string, unknown> = {}) {
  const nodeMap = new Map(workflowNodes.map((node) => [node.id, node] as const));
  return {
    viewportRef: { current: null as HTMLDivElement | null },
    rootRef: { current: null },
    patternRef: { current: null },
    dotRef: { current: null },
    viewportClassName: "test",
    canvasZoom: 1,
    canvasPan: { x: 0, y: 0 },
    canvasZoomRef: { current: 1 },
    canvasPanRef: { current: { x: 0, y: 0 } },
    canvasGridSize: 16,
    canvasDotRadius: 1,
    displayedEdges: edges,
    referenceEdges: edges,
    nodeMap,
    selectedEdgeId: null,
    selectedNodeId: null,
    visibleNodes: workflowNodes,
    highlightedNodeIds: new Set<WorkflowNodeId>(),
    connectionDraft: null,
    connectionPreview: null,
    composerNodeId: null,
    editingTextNodeId: null,
    modelCatalog: [],
    currentModel: "",
    menuOpen: false,
    menuAnchorLabel: null,
    menuPosition: null,
    quickConnect: null,
    quickConnectOptions: [],
    groups: [],
    multiSelectNodes: [],
    onArrangeSelection: noop,
    onDuplicateSelection: noop,
    onGroupSelection: noop,
    onAddSelectionToChat: noop,
    onBackgroundClick: noop,
    onDoubleClick: noop,
    onContextMenu: noop,
    onPointerDown: noop,
    onDrop: noop,
    onSelectEdge: noop,
    onSelectNode: noop,
    onFocusAgent: noop,
    onOpenDirector: noop,
    onDownloadText: noop,
    onPortClick: noop,
    onPortPointerDown: noop,
    onDragStart: noop,
    onResizeStart: noop,
    onTryAction: noop,
    onGroupFrameDragStart: noop,
    onTitleRename: noop,
    onInlineContentChange: noop,
    onCloseInlineEdit: noop,
    onExpandInlineEdit: noop,
    onComposerClose: noop,
    onOpenTextEditor: noop,
    onExpandTextEditor: noop,
    onPromptCommit: noop,
    onSwitchModel: noop,
    onRemoveComposerReference: noop,
    onComposerSubmission: noop,
    onCloseMenu: noop,
    onPickMenu: noop,
    onPickMenuResource: noop,
    getNodeTitle: () => "t",
    onCloseQuickConnect: noop,
    onPickQuickConnect: noop,
    isLegalConnectionTarget: () => true,
    ...extra,
  };
}

const STAGE = (props: Record<string, unknown>) => createElement(CanvasStage as unknown as React.ComponentType<Record<string, unknown>>, props);

test("L0：相同 props 重渲父级，Stage/节点卡零重渲（memo 链闭合）", () => {
  const workflow = genThousandNodeWorkflow(60, 40);
  const nodes = workflow.nodes.filter((node) => node.kind !== "start" && node.kind !== "end");
  const props = makeStageProps(nodes, workflow.edges);
  const host = render(STAGE(props));
  measureViewport(1280, 720, props.viewportRef.current);
  // DOM 已收敛到视口内（测量重渲时幸存卡 memo 跳过，卸载的不在 DOM）。
  const domCards = host.querySelectorAll("[data-node-card]").length;
  assert.ok(domCards > 0 && domCards < 60, `测量后 DOM 应只剩视口内卡片，实际 ${domCards}`);
  const afterMount = __cardRenderCount();
  assert.ok(afterMount > 0, "挂载期应有卡片渲染");
  // 同一 props 对象：Stage 自身也必须跳过（memo 边界生效）。
  act(() => hosts[hosts.length - 1]!.root.render(STAGE(props)));
  assert.equal(__cardRenderCount(), afterMount, "全等 props 重渲不应触发 Stage");
  // 模拟 banner 消退等无关更新：某个非画布 prop 变化让 Stage 重渲，节点卡仍零重渲。
  act(() => hosts[hosts.length - 1]!.root.render(STAGE({ ...props, menuAnchorLabel: "无关更新" })));
  assert.equal(__cardRenderCount(), afterMount, "无关 prop 变化不应重渲任何节点卡");
});

test("L0：EdgeLayer memo——父级无关重渲不再触发边层渲染", () => {
  const workflow = genThousandNodeWorkflow(20, 15);
  const nodes = workflow.nodes.filter((node) => node.kind !== "start" && node.kind !== "end");
  const nodeMap = new Map(nodes.map((node) => [node.id, node] as const));
  const layerProps = { edges: workflow.edges, nodesById: nodeMap, selectedEdgeId: null, selectedNodeId: null, onSelectEdge: noop, onDeleteEdge: noop };
  const host = render(createElement(WorkflowEdgeLayer, layerProps));
  assert.ok(host.querySelectorAll("[data-workflow-edge-path]").length > 0);
  const mountCurveCalls = vi.mocked(buildCurve).mock.calls.length;
  assert.ok(mountCurveCalls > 0);
  // props 全等的父级重渲：memo 层应跳过（buildCurve 不再被调用）。
  act(() => createRootRerender(host, createElement(WorkflowEdgeLayer, layerProps)));
  assert.equal(vi.mocked(buildCurve).mock.calls.length, mountCurveCalls, "props 全等的父级重渲不应触发边层渲染");
  // 数据真变（选中边）：应重渲。
  act(() => createRootRerender(host, createElement(WorkflowEdgeLayer, { ...layerProps, selectedEdgeId: workflow.edges[0]!.id })));
  assert.ok(vi.mocked(buildCurve).mock.calls.length > mountCurveCalls, "选中态变化应触发边层重渲");
});

function createRootRerender(host: HTMLDivElement, node: React.ReactElement) {
  // render() 帮手已把 root 存进 hosts；此处取同一个 root 重渲。
  const entry = hosts[hosts.length - 1]!;
  assert.equal(entry.host, host);
  entry.root.render(node);
}

test("L1：千节点初次挂载只渲染视口内节点（DOM 元素 <10k，卡片 <100）", () => {
  const workflow = genThousandNodeWorkflow(1000, 1000);
  const nodes = workflow.nodes.filter((node) => node.kind !== "start" && node.kind !== "end");
  assert.equal(nodes.length, 1000);
  const props = makeStageProps(nodes, workflow.edges);
  const host = render(STAGE(props));
  measureViewport(1280, 720, props.viewportRef.current);
  const cards = host.querySelectorAll("[data-node-card]");
  assert.ok(cards.length > 0 && cards.length < 100, `视口内卡片应为 0-100，实际 ${cards.length}`);
  const totalDom = document.getElementsByTagName("*").length;
  assert.ok(totalDom < 10_000, `总 DOM 元素应 <10000，实际 ${totalDom}`);
  // 视口（1280×720 + 400 buffer，zoom 1）外的节点确实不在 DOM：node 999 位于 (col19,row24)=(6460,7200)。
  assert.equal(host.querySelector('[data-node-id="node_perf_999"]'), null);
});

test("L1：拖拽豁免——视口外节点在 dragExemptNodeIds 中保持挂载", () => {
  const workflow = genThousandNodeWorkflow(1000, 1000);
  const nodes = workflow.nodes.filter((node) => node.kind !== "start" && node.kind !== "end");
  const props = makeStageProps(nodes, workflow.edges);
  const root = createRoot(document.createElement("div"));
  act(() => root.render(STAGE(props)));
  measureViewport(1280, 720, props.viewportRef.current);
  act(() => root.render(STAGE({ ...props, dragExemptNodeIds: new Set(["node_perf_999" as WorkflowNodeId]) })));
  const viewport = props.viewportRef.current!;
  const cards = viewport.querySelectorAll("[data-node-card]");
  assert.ok(Array.from(cards).some((card) => (card as HTMLElement).dataset.nodeId === "node_perf_999"), "豁免节点应保持挂载");
  act(() => root.unmount());
});

test("L2：拖拽帧 DOM 直写走索引——不触发 nodes 线性扫", () => {
  const workflow = genThousandNodeWorkflow(200, 200);
  const nodeIndex = buildNodeIndex(workflow);
  const edgeIndex = buildEdgeIndex(workflow);
  // 索引正确性与 O(n) 版对齐。
  const adjacency = edgeIndex.get("node_perf_10" as WorkflowNodeId)!;
  const brute = getWorkflowNodeEdges(workflow, "node_perf_10" as WorkflowNodeId);
  assert.equal(adjacency.in.length, brute.incoming.length);
  assert.equal(adjacency.out.length, brute.outgoing.length);
  assert.equal(nodeIndex.get("node_perf_10" as WorkflowNodeId)!.id, "node_perf_10");

  // scope 内放被拖卡与一条邻接边的两条路径。
  const host = document.createElement("div");
  const card = document.createElement("div");
  card.dataset.nodeCard = "";
  card.dataset.nodeId = "node_perf_10";
  host.append(card);
  const connected = [...adjacency.out, ...adjacency.in];
  const pathElements = connected.slice(0, 1).flatMap((edge) => {
    const a = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const b = document.createElementNS("http://www.w3.org/2000/svg", "path");
    a.setAttribute("data-workflow-edge-path", edge.id);
    b.setAttribute("data-workflow-edge-path", edge.id);
    host.append(a, b);
    return [a, b];
  });
  const findSpy = vi.spyOn(workflow.nodes, "find");
  updateDragDom(host, "node_perf_10" as WorkflowNodeId, { x: 1234, y: 5678 }, nodeIndex, edgeIndex);
  assert.equal(findSpy.mock.calls.length, 0, "拖拽帧不应再线性扫 nodes");
  assert.equal(card.style.transform, "translate3d(1234px, 5678px, 0)");
  for (const element of pathElements) assert.ok(element.getAttribute("d")!.length > 0, "邻接边路径应被直写");
});

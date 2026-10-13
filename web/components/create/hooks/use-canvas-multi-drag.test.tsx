/** @vitest-environment jsdom */

/**
 * 命令桥插桩：zhiying:canvas-selection-align / zhiying:canvas-container-op
 * 事件 → useCanvasMultiDrag 挂载的命令监听 → 一次 pushCanvasSnapshot + 一次 setWorkflow。
 * 覆盖「每次点击恰好一条撤销记录」与容器命令（折叠/展开/复制）落账语义。
 */

import assert from "node:assert/strict";
import { act, createElement, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test } from "vitest";

import {
  WORKFLOW_SCHEMA_VERSION,
  buildEdge,
  createNodeFromTemplate,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { emitSelectionAlign } from "@/lib/zhiying/selection-align";
import { emitContainerOp, CONTAINER_COLLAPSED_SIZE } from "@/lib/zhiying/container-ops";
import { useCanvasMultiDrag } from "./use-canvas-multi-drag";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function node(id: string, kind: "text" | "frame", box: WorkflowNode["box"], config: WorkflowNode["config"] = {}): WorkflowNode {
  return { ...createNodeFromTemplate(kind, { x: box.x, y: box.y }, {}, id as WorkflowNodeId), box, config };
}

let snapshotPushes = 0;
let current: WorkflowDocument | null = null;

function Harness({ initial }: { initial: WorkflowDocument }) {
  const [workflow, setWorkflow] = useState(initial);
  current = workflow;
  const canvasZoomRef = useRef(1);
  const canvasPanRef = useRef({ x: 0, y: 0 });
  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  const gridSnapRef = useRef(false);
  useCanvasMultiDrag({
    workflow,
    setWorkflow,
    multiDragDraft: null,
    setMultiDragDraft: () => undefined,
    canvasZoomRef,
    canvasPanRef,
    canvasViewportRef,
    gridSnapRef,
    pushCanvasSnapshot: () => { snapshotPushes += 1; },
    suppressPostDragClicks: () => undefined,
  });
  return null;
}

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

function mount(initial: WorkflowDocument) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(createElement(Harness, { initial })));
  hosts.push({ host, root });
}

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

function doc(nodes: WorkflowNode[], edges: WorkflowDocument["edges"] = []): WorkflowDocument {
  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    projectId: "command-bridge",
    title: "命令桥",
    prompt: "",
    updatedAt: new Date().toISOString(),
    nodes,
    edges,
    textNodeSequence: 0,
  };
}

test("对齐命令：一次点击恰好一条快照 + 左对齐坐标落位", () => {
  snapshotPushes = 0;
  const a = node("n_a", "text", { x: 100, y: 200, width: 200, height: 100 });
  const b = node("n_b", "text", { x: 500, y: 80, width: 100, height: 50 });
  mount(doc([a, b]));
  act(() => emitSelectionAlign(["n_a" as WorkflowNodeId, "n_b" as WorkflowNodeId], "left"));
  assert.equal(snapshotPushes, 1, "一次对齐命令恰好一条撤销记录");
  assert.equal(current!.nodes.find((item) => item.id === ("n_b" as WorkflowNodeId))!.box.x, 100);
  assert.equal(current!.nodes.find((item) => item.id === ("n_b" as WorkflowNodeId))!.box.y, 80);
});

test("空命令不落账：单节点集合对齐 → 0 快照 + 工作流原样", () => {
  snapshotPushes = 0;
  mount(doc([node("n_a", "text", { x: 100, y: 100, width: 200, height: 100 })]));
  act(() => emitSelectionAlign(["n_a" as WorkflowNodeId], "left"));
  assert.equal(snapshotPushes, 0);
});

test("容器折叠/展开命令：折叠保留展开尺寸 → 展开复原，各一条快照", () => {
  snapshotPushes = 0;
  const frame = node("frame1", "frame", { x: 0, y: 0, width: 400, height: 300 });
  const child = node("child1", "text", { x: 40, y: 40, width: 120, height: 60 }, { containerId: "frame1" });
  mount(doc([frame, child]));
  act(() => emitContainerOp({ action: "collapse", nodeIds: ["frame1" as WorkflowNodeId] }));
  assert.equal(snapshotPushes, 1);
  const folded = current!.nodes.find((item) => item.id === ("frame1" as WorkflowNodeId))!;
  assert.equal(folded.box.width, CONTAINER_COLLAPSED_SIZE.width);
  assert.equal(current!.nodes.find((item) => item.id === ("child1" as WorkflowNodeId))!.visible, false);
  act(() => emitContainerOp({ action: "expand", nodeIds: ["frame1" as WorkflowNodeId] }));
  assert.equal(snapshotPushes, 2);
  const expanded = current!.nodes.find((item) => item.id === ("frame1" as WorkflowNodeId))!;
  assert.equal(expanded.box.width, 400);
  assert.equal(current!.nodes.find((item) => item.id === ("child1" as WorkflowNodeId))!.visible, true);
});

test("容器复制命令：子节点数与内部边数随克隆 + 新 id 不冲突", () => {
  snapshotPushes = 0;
  const frame = node("frame1", "frame", { x: 0, y: 0, width: 400, height: 300 });
  const a = node("ca", "text", { x: 40, y: 40, width: 120, height: 60 }, { containerId: "frame1" });
  const b = node("cb", "text", { x: 200, y: 160, width: 120, height: 60 }, { containerId: "frame1" });
  const edges = [buildEdge("ca" as WorkflowNodeId, "cb" as WorkflowNodeId, "reference", "参考", "a→b")];
  const initial = doc([frame, a, b], edges);
  mount(initial);
  act(() => emitContainerOp({ action: "duplicate", nodeIds: ["frame1" as WorkflowNodeId] }));
  assert.equal(snapshotPushes, 1);
  assert.equal(current!.nodes.length, initial.nodes.length + 3); // 容器+2 子
  assert.equal(current!.edges.length, 2); // 原 1 内部边 + 克隆 1
  const ids = new Set(current!.nodes.map((item) => item.id));
  assert.equal(ids.size, current!.nodes.length, "无 id 冲突");
  const cloneChildren = current!.nodes.filter((item) => item.config.containerId !== "frame1" && typeof item.config.containerId === "string");
  assert.equal(cloneChildren.length, 2);
  const clonedEdge = current!.edges.find((edge) => edge.id !== edges[0]!.id)!;
  assert.ok(cloneChildren.some((item) => item.id === clonedEdge.source.nodeId));
  assert.ok(cloneChildren.some((item) => item.id === clonedEdge.target.nodeId));
});

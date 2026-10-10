/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow, type WorkflowEdgeId, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { WorkflowEdgeLayer } from "./workflow-edge-layer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
});

type Ids = { edge: WorkflowEdgeId; source: WorkflowNodeId; target: WorkflowNodeId };

function renderLayer(opts?: { select?: (ids: Ids) => { edge?: WorkflowEdgeId; node?: WorkflowNodeId } }) {
  let workflow = createEmptyWorkflow();
  const source = addWorkflowNode(workflow, "text", { x: 120, y: 120 });
  workflow = source.workflow;
  const target = addWorkflowNode(workflow, "image", { x: 520, y: 120 });
  workflow = target.workflow;
  const connected = connectWorkflowNodes(workflow, source.nodeId!, target.nodeId!);
  const ids: Ids = { edge: connected.edgeId!, source: source.nodeId!, target: target.nodeId! };
  const sel = opts?.select?.(ids) ?? {};

  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(
    <svg>
      <WorkflowEdgeLayer
        edges={connected.workflow.edges}
        nodesById={new Map(connected.workflow.nodes.map((node) => [node.id, node]))}
        selectedEdgeId={sel.edge ?? null}
        selectedNodeId={sel.node ?? null}
        onSelectEdge={vi.fn()}
      />
    </svg>,
  ));
  return ids;
}

function groupFor(edge: WorkflowEdgeId) {
  return host!.querySelector(`g[data-edge-id="${edge}"]`)!;
}

test("图层结构：光晕/命中区/底衬/主线/端点/流光/彗星 + 渐变定义", () => {
  const { edge } = renderLayer();
  const group = groupFor(edge);
  expect(group.querySelector(".edge-halo")).not.toBeNull();
  expect(group.querySelector(".edge-base")).not.toBeNull();
  expect(group.querySelector(".edge-main")).not.toBeNull();
  expect(group.querySelectorAll(".edge-dot")).toHaveLength(2);
  expect(group.querySelector(".edge-flow")).not.toBeNull();
  expect(group.querySelector(".edge-comet")).not.toBeNull();
  expect(group.querySelector("linearGradient")).not.toBeNull();
  // 中点控件与箭头已随对齐撤掉（删除/重连走右键菜单）。
  expect(group.querySelector("[data-edge-delete]")).toBeNull();
  expect(group.querySelector("[data-edge-reconnect]")).toBeNull();
  expect(group.querySelector(".edge-arrow")).toBeNull();
});

test("命中区 16px 透明，点击选中边", () => {
  const onSelectEdge = vi.fn();
  let workflow = createEmptyWorkflow();
  const source = addWorkflowNode(workflow, "text", { x: 120, y: 120 });
  workflow = source.workflow;
  const target = addWorkflowNode(workflow, "image", { x: 520, y: 120 });
  workflow = target.workflow;
  const connected = connectWorkflowNodes(workflow, source.nodeId!, target.nodeId!);
  const edge = connected.edgeId!;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(
    <svg>
      <WorkflowEdgeLayer
        edges={connected.workflow.edges}
        nodesById={new Map(connected.workflow.nodes.map((node) => [node.id, node]))}
        selectedEdgeId={null}
        selectedNodeId={null}
        onSelectEdge={onSelectEdge}
      />
    </svg>,
  ));
  const hit = host!.querySelector<SVGPathElement>(`[data-workflow-edge="${edge}"]`)!;
  expect(hit.getAttribute("stroke-width")).toBe("16");
  act(() => hit.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
  expect(onSelectEdge).toHaveBeenCalledTimes(1);
  expect(onSelectEdge).toHaveBeenCalledWith(edge);
});

test("选中边打 data-edge-selected 标记", () => {
  const { edge } = renderLayer({ select: ({ edge }) => ({ edge }) });
  expect(groupFor(edge).hasAttribute("data-edge-selected")).toBe(true);
});

test("选中节点时邻接边标记 data-edge-adjacent、不带选中态", () => {
  const { edge, source } = renderLayer({ select: ({ source }) => ({ node: source }) });
  const group = groupFor(edge);
  expect(group?.hasAttribute("data-edge-adjacent")).toBe(true);
  expect(group?.hasAttribute("data-edge-selected")).toBe(false);
  expect(source).toBeTruthy();
});

test("悬停命中区写 data-edge-hover（DOM 属性驱动，不经 React state）", () => {
  const { edge } = renderLayer();
  const group = groupFor(edge);
  const hit = host!.querySelector<SVGPathElement>(`[data-workflow-edge="${edge}"]`)!;
  act(() => hit.dispatchEvent(new Event("pointerover", { bubbles: true })));
  expect(group.hasAttribute("data-edge-hover")).toBe(true);
  act(() => hit.dispatchEvent(new Event("pointerout", { bubbles: true })));
  expect(group.hasAttribute("data-edge-hover")).toBe(false);
});

test("idle 边基线无内联动画：动画全部由 CSS 类驱动", () => {
  const { edge } = renderLayer();
  const base = host!.querySelector<SVGPathElement>(`g[data-edge-id="${edge}"] .edge-base`);
  expect(base).not.toBeNull();
  expect(base!.getAttribute("stroke-dasharray")).toBeNull();
  expect(base!.getAttribute("style") ?? "").not.toContain("animation");
  expect(base!.getAttribute("vector-effect")).toBe("non-scaling-stroke");
});

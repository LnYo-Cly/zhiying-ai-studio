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

function renderLayer(opts?: { select?: (ids: Ids) => { edge?: WorkflowEdgeId; node?: WorkflowNodeId }; controlsOnly?: boolean; selectedControlsInOverlay?: boolean; onReconnectEdge?: (edgeId: WorkflowEdgeId) => void }) {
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
        onDeleteEdge={vi.fn()}
        onReconnectEdge={opts?.onReconnectEdge ?? vi.fn()}
        controlsOnly={opts?.controlsOnly}
        selectedControlsInOverlay={opts?.selectedControlsInOverlay}
      />
    </svg>,
  ));
  return ids;
}

test("选中边时，重连把手回调原边 id", () => {
  const onReconnect = vi.fn();
  const { edge } = renderLayer({ select: ({ edge }) => ({ edge }), onReconnectEdge: onReconnect });
  const handle = host!.querySelector<SVGGElement>(`[data-edge-reconnect="${edge}"]`);
  expect(handle).not.toBeNull();
  act(() => handle!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
  expect(onReconnect).toHaveBeenCalledTimes(1);
  expect(onReconnect).toHaveBeenCalledWith(edge);
});

test("选中节点时邻接边在 overlay 层不出控件", () => {
  renderLayer({ select: ({ source }) => ({ node: source }), controlsOnly: true });
  expect(host!.querySelector("[data-edge-delete]")).toBeNull();
  expect(host!.querySelector("[data-edge-reconnect]")).toBeNull();
});

test("选中节点时邻接边标记 data-edge-adjacent、不带选中态", () => {
  const { edge, source } = renderLayer({ select: ({ source }) => ({ node: source }) });
  const group = host!.querySelector(`g[data-edge-id="${edge}"]`);
  expect(group?.hasAttribute("data-edge-adjacent")).toBe(true);
  expect(group?.hasAttribute("data-edge-selected")).toBe(false);
  expect(source).toBeTruthy();
});

test("选中边在 overlay 层渲染控件且仅该边", () => {
  const { edge } = renderLayer({ select: ({ edge }) => ({ edge }), controlsOnly: true });
  expect(host!.querySelectorAll("[data-edge-delete]")).toHaveLength(1);
  expect(host!.querySelector(`[data-edge-reconnect="${edge}"]`)).not.toBeNull();
});

test("idle 边为实线：基线路径无虚线、无内联动画、屏幕恒定线宽", () => {
  const { edge } = renderLayer();
  const base = host!.querySelector<SVGPathElement>(`g[data-edge-id="${edge}"] .edge-base`);
  expect(base).not.toBeNull();
  expect(base!.getAttribute("stroke-dasharray")).toBeNull();
  expect(base!.getAttribute("style") ?? "").not.toContain("animation");
  expect(base!.getAttribute("vector-effect")).toBe("non-scaling-stroke");
});

test("悬停命中区写 data-edge-hover（DOM 属性驱动，不经 React state）", () => {
  const { edge } = renderLayer();
  const group = host!.querySelector(`g[data-edge-id="${edge}"]`)!;
  const hit = host!.querySelector<SVGPathElement>(`[data-workflow-edge="${edge}"]`)!;
  expect(hit.getAttribute("stroke-width")).toBe("12");
  act(() => hit.dispatchEvent(new Event("pointerover", { bubbles: true })));
  expect(group.hasAttribute("data-edge-hover")).toBe(true);
  act(() => hit.dispatchEvent(new Event("pointerout", { bubbles: true })));
  expect(group.hasAttribute("data-edge-hover")).toBe(false);
});

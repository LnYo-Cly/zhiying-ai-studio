/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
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

test("选中边时，重连把手回调原边 id", () => {
  let workflow = createEmptyWorkflow();
  const source = addWorkflowNode(workflow, "text", { x: 120, y: 120 });
  workflow = source.workflow;
  const target = addWorkflowNode(workflow, "image", { x: 520, y: 120 });
  workflow = target.workflow;
  const connected = connectWorkflowNodes(workflow, source.nodeId!, target.nodeId!);
  const edge = connected.edgeId!;
  const onReconnect = vi.fn();

  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(
    <svg>
      <WorkflowEdgeLayer
        edges={connected.workflow.edges}
        nodesById={new Map(connected.workflow.nodes.map((node) => [node.id, node]))}
        selectedEdgeId={edge}
        selectedNodeId={null}
        onSelectEdge={vi.fn()}
        onDeleteEdge={vi.fn()}
        onReconnectEdge={onReconnect}
      />
    </svg>,
  ));

  const handle = host.querySelector<SVGGElement>(`[data-edge-reconnect="${edge}"]`);
  expect(handle).not.toBeNull();
  act(() => handle!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
  expect(onReconnect).toHaveBeenCalledTimes(1);
  expect(onReconnect).toHaveBeenCalledWith(edge);
});

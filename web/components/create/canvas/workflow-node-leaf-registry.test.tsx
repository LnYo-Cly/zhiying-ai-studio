/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, getWorkflowNodeTemplate, type WorkflowNode, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { renderMiniPreview, workflowNodeLeafRenderers } from "./workflow-node-preview";
import { WORKFLOW_NODE_KINDS } from "@/lib/zhiying/workflow-types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const noop = () => {};

function makeNode(kind: WorkflowNodeKind): WorkflowNode {
  const workflow = addWorkflowNode(createEmptyWorkflow(), kind, { x: 100, y: 100 }).workflow;
  return workflow.nodes.at(-1)!;
}

/** 本任务登记了叶子的新 kind（art-critique 无能力未登记，故不在列）。 */
const REGISTERED_KINDS = Object.keys(workflowNodeLeafRenderers) as WorkflowNodeKind[];

describe("整合接线：新 kind 走叶子渲染而非兜底", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  test("登记表覆盖 13 个新 kind，且全部属于白名单", () => {
    expect(REGISTERED_KINDS.length).toBe(13);
    for (const kind of REGISTERED_KINDS) {
      expect(WORKFLOW_NODE_KINDS).toContain(kind);
    }
  });

  test.each(REGISTERED_KINDS)("%s 渲染真实叶子，不落「未实现」兜底", (kind) => {
    act(() => {
      root.render(<>{renderMiniPreview(makeNode(kind), getWorkflowNodeTemplate(kind), noop)}</>);
    });
    expect(host.querySelector("[data-node-unimplemented]")).toBeNull();
  });

  test("未登记的白名单 kind（art-critique）落兜底且文案明确", () => {
    expect(workflowNodeLeafRenderers["art-critique"]).toBeUndefined();
    act(() => {
      root.render(<>{renderMiniPreview(makeNode("art-critique"), getWorkflowNodeTemplate("art-critique"), noop)}</>);
    });
    expect(host.querySelector("[data-node-unimplemented]")).not.toBeNull();
    expect(host.textContent).toContain("内容预览未实现");
  });

  test("背板容器渲染容器提示，不是占位图", () => {
    act(() => {
      root.render(<>{renderMiniPreview(makeNode("frame"), getWorkflowNodeTemplate("frame"), noop)}</>);
    });
    expect(host.querySelector("[data-node-frame]")).not.toBeNull();
    expect(host.textContent).toContain("拖动节点进此区域即可收纳");
  });
});

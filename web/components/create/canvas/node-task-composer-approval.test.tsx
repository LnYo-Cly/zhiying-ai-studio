/** @vitest-environment jsdom */

// 节点任务条的审批拒绝：与聊天流审批卡一致——拒绝可带原因，空原因不带 note，取消不触发决议。

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowNode } from "@/lib/zhiying/workflow-model";

const decideApproval = vi.hoisted(() => vi.fn());

// 状态条由 hook 的远端 view 驱动：这里把 view 固定在 waiting_approval，只验证拒绝交互与透传。
vi.mock("@/components/canvas/use-node-task", () => ({
  useNodeTask: () => ({
    view: { status: "waiting_approval", submitting: false, approval: { toolName: "workspace_propose_ops", waitId: "w1" } },
    busy: false,
    submitInstruction: vi.fn(),
    answerAsk: vi.fn(),
    decideApproval,
    cancel: vi.fn(),
    retry: vi.fn(),
  }),
}));

import { NodeTaskComposer } from "./node-task-composer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  decideApproval.mockReset();
});

function clipNode(): WorkflowNode {
  const result = addWorkflowNode(createEmptyWorkflow(), "smart-clip", { x: 0, y: 0 });
  return result.workflow.nodes.at(-1)!;
}

function render(): HTMLDivElement {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(
    <NodeTaskComposer
      node={clipNode()}
      onClose={vi.fn()}
      onPromptCommit={vi.fn()}
      onSubmitTask={vi.fn(async () => ({ id: "task_1" } as never))}
    />,
  ));
  return host;
}

function clickByText(container: HTMLElement, text: string) {
  const button = Array.from(container.querySelectorAll("button")).find((item) => item.textContent?.trim() === text);
  assert.ok(button, `missing button ${text}`);
  act(() => button!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
}

test("拒绝展开备注框，确认拒绝把备注透传", () => {
  const container = render();
  assert.ok(container.querySelector("[data-node-task-status='waiting_approval']"));
  clickByText(container, "拒绝");
  const textarea = container.querySelector("[data-node-task-reject-note] textarea") as HTMLTextAreaElement | null;
  assert.ok(textarea, "应展开拒绝备注框");
  assert.equal(textarea!.maxLength, 500);
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setValue.call(textarea, "先改分镜再来");
    textarea!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  clickByText(container, "确认拒绝");
  expect(decideApproval).toHaveBeenCalledWith("reject", "先改分镜再来");
});

test("空备注确认拒绝不带 note", () => {
  const container = render();
  clickByText(container, "拒绝");
  clickByText(container, "确认拒绝");
  expect(decideApproval).toHaveBeenCalledWith("reject", undefined);
});

test("取消退出备注框，不触发决议", () => {
  const container = render();
  clickByText(container, "拒绝");
  clickByText(container, "取消");
  assert.equal(container.querySelector("[data-node-task-reject-note]"), null);
  expect(decideApproval).not.toHaveBeenCalled();
});

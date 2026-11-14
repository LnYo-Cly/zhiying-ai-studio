/** @vitest-environment jsdom */

// 单条旧形态审批卡（request_generation 扁平 payload / workspace_propose_ops）外观与行为保持不变：
// 报价预估 + 参数胶囊 + 批准/拒绝（拒绝可带备注）；不出现批量勾选与 quote 交互。

import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { AgentPreviewTask } from "./agent-preview-task";
import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function render(node: ReactElement) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
}

function legacyGeneration(): AgentOperationPreview {
  return {
    id: "approval_wait_legacy",
    waitId: "wait_legacy",
    toolName: "request_generation",
    status: "pending",
    createdAt: "2026-11-20T00:00:00Z",
    text: "雨夜街道，主角回头",
    operations: [{
      id: "approval_op_wait_legacy",
      kind: "generate-video",
      title: "生成视频",
      summary: "雨夜街道，主角回头 · m-video-a · 9:16",
      confirmRequired: true,
      payload: { modality: "video", modelId: "m-video-a", prompt: "雨夜街道，主角回头", aspectRatio: "9:16", count: 1, estimatedCredits: 30 },
    }],
  };
}

test("单条旧审批卡：报价、参数胶囊与批准/拒绝按钮保持原样", () => {
  const onApply = vi.fn();
  const onCancel = vi.fn();
  render(<AgentPreviewTask preview={legacyGeneration()} onApply={onApply} onCancel={onCancel} />);
  expect(document.querySelector("[data-agent-preview]")).toBeTruthy();
  expect(document.querySelector("[data-batch-approval]")).toBeNull();
  expect(document.body.textContent).toContain("生成审批");
  expect(document.querySelector("[data-confirm-cost]")?.textContent).toContain("30");
  expect(document.querySelector("[data-confirm-params]")?.textContent).toContain("模型 m-video-a");
  expect(document.querySelector("[data-confirm-params]")?.textContent).toContain("比例 9:16");
  expect(document.body.textContent).toContain("不再询问（自动放行付费生成）");

  const approve = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("确认并批准"))!;
  act(() => approve.click());
  expect(onApply).toHaveBeenCalledOnce();
});

test("单条旧审批卡：拒绝仍可填写备注并随决议投递", () => {
  const onCancel = vi.fn();
  render(<AgentPreviewTask preview={legacyGeneration()} onApply={() => {}} onCancel={onCancel} />);
  const reject = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "拒绝")!;
  act(() => reject.click());
  const note = document.querySelector<HTMLTextAreaElement>("[data-agent-reject-note] textarea")!;
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(note, "换成 16:9");
    note.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const confirm = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "确认拒绝")!;
  act(() => confirm.click());
  expect(onCancel).toHaveBeenCalledWith("换成 16:9");
});

test("workspace_propose_ops 旧卡：画布操作仍走原按钮组合", () => {
  const preview: AgentOperationPreview = {
    id: "approval_ops",
    waitId: "wait_ops",
    toolName: "workspace_propose_ops",
    status: "pending",
    createdAt: "2026-11-20T00:00:00Z",
    text: "加一个分镜",
    operations: [{ id: "op_1", kind: "add-node", title: "加节点", summary: "新增分镜节点", confirmRequired: true }],
  };
  render(<AgentPreviewTask preview={preview} onApply={() => {}} onCancel={() => {}} onApproveSession={() => {}} />);
  expect(document.querySelector("[data-agent-preview]")).toBeTruthy();
  expect(document.body.textContent).toContain("画布操作审批");
  expect(document.body.textContent).toContain("本会话批准");
});

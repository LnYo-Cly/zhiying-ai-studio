/** @vitest-environment jsdom */

/**
 * 跟随浮标与节点任务条的交互回归（两者此前函数覆盖 0%）。
 *
 * 任务条只对 smart-clip / director 两个 kind 有 meta，因此用 smart-clip 驱动。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { FollowPill } from "./follow-pill";
import { NodeTaskComposer } from "./node-task-composer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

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

function clipNode(): WorkflowNode {
  const result = addWorkflowNode(createEmptyWorkflow(), "smart-clip", { x: 0, y: 0 });
  return result.workflow.nodes.at(-1)!;
}

const byLabel = (host: HTMLElement, label: string) => host.querySelector(`[aria-label="${label}"]`) as HTMLElement | null;
const submitHandle = { id: "task_1" } as never;

// ---------- FollowPill ----------

test("跟随浮标渲染标题与取消按钮", () => {
  const host = render(<FollowPill title="正在跟随 Markdown" onCancel={vi.fn()} />);
  assert.ok(host.querySelector("[data-follow-pill]"));
  assert.match(host.textContent ?? "", /正在跟随 Markdown/);
  assert.ok(byLabel(host, "取消跟随"));
});

test("跟随浮标点取消回调 onCancel", () => {
  const onCancel = vi.fn();
  const host = render(<FollowPill title="跟随" onCancel={onCancel} />);
  act(() => { byLabel(host, "取消跟随")!.click(); });
  assert.equal(onCancel.mock.calls.length, 1);
});

// ---------- NodeTaskComposer ----------

function mountComposer(overrides: Partial<Parameters<typeof NodeTaskComposer>[0]> = {}) {
  const spies = {
    onClose: vi.fn(),
    onPromptCommit: vi.fn(),
    onSubmitTask: vi.fn(async () => submitHandle),
  };
  const host = render(<NodeTaskComposer
    node={clipNode()}
    onClose={spies.onClose}
    onPromptCommit={spies.onPromptCommit}
    onSubmitTask={spies.onSubmitTask}
    {...overrides}
  />);
  return { host, spies };
}

test("任务条渲染并带节点 id", () => {
  const node = clipNode();
  const host = render(<NodeTaskComposer node={node} onClose={vi.fn()} onPromptCommit={vi.fn()} onSubmitTask={vi.fn(async () => submitHandle)} />);
  const root = host.querySelector("[data-node-task-composer]");
  assert.ok(root, "应渲染任务条");
  assert.equal(root!.getAttribute("data-node-id"), node.id);
});

test("任务条关闭按钮回调 onClose", () => {
  const { host, spies } = mountComposer();
  act(() => { byLabel(host, "关闭任务条")!.click(); });
  assert.equal(spies.onClose.mock.calls.length, 1);
});

test("任务条提示词为空时提交禁用", () => {
  const { host } = mountComposer();
  const send = byLabel(host, "提交剪辑任务");
  assert.ok(send, "应有提交按钮");
  assert.equal((send as HTMLButtonElement).disabled, true, "空提示词不得提交");
});

test("任务条预设 chip 填充提示词并提交回调 onPromptCommit", () => {
  const { host, spies } = mountComposer();
  const chip = [...host.querySelectorAll("button")].find((button) => (button.textContent ?? "").includes("顺序成片"));
  assert.ok(chip, "应有预设 chip");
  act(() => { chip!.click(); });
  assert.equal(spies.onPromptCommit.mock.calls.length, 1);
  assert.match(String(spies.onPromptCommit.mock.calls[0]![0]), /按输入顺序把素材拼成一条成片/);
});

test("任务条预设填充后提交可用并回调 onSubmitTask", async () => {
  const { host, spies } = mountComposer();
  // 提示词走 ComposerRichInput（富文本），jsdom 里改用预设 chip 驱动到同一 setPrompt 路径。
  const chip = [...host.querySelectorAll("button")].find((button) => (button.textContent ?? "").includes("节奏混剪"));
  assert.ok(chip, "应有预设 chip");
  act(() => { chip!.click(); });
  const send = byLabel(host, "提交剪辑任务") as HTMLButtonElement;
  assert.equal(send.disabled, false, "填充提示词后应可提交");
  await act(async () => { send.click(); });
  assert.equal(spies.onSubmitTask.mock.calls.length, 1);
});

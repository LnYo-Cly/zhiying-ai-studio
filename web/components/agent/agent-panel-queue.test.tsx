/** @vitest-environment jsdom */

// 运行中排队：宿主给了 onRemoveQueued 时输入区不锁、排队列表可撤回；问卷待答照旧锁定。

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { AgentPanel } from "./agent-panel";
import type { AgentPanelProps } from "./agent-panel-types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
// jsdom 不实现 scrollIntoView（问卷卡出现时会调用）。
Element.prototype.scrollIntoView ??= () => {};

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function render(overrides: Partial<AgentPanelProps>) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(
    <AgentPanel messages={[]} preview={null} canUndo={false} onSubmit={() => {}} onApply={() => {}} onCancel={() => {}} onUndo={() => {}} {...overrides} />,
  ));
}

const editable = () => document.querySelector("[contenteditable]")?.getAttribute("contenteditable");

test("运行中可排队：输入区保持可编辑，排队消息可撤回", () => {
  const onRemoveQueued = vi.fn();
  render({ busy: true, queuedMessages: [{ id: "q1", text: "再加一个镜头" }], onRemoveQueued });
  expect(editable()).toBe("true");
  expect(document.body.textContent).toContain("排队中 1 条");
  act(() => document.querySelector<HTMLButtonElement>('button[aria-label="撤回排队消息：再加一个镜头"]')!.click());
  expect(onRemoveQueued).toHaveBeenCalledWith("q1");
});

test("发送失败暂停时提示并可继续", () => {
  const onResumeQueue = vi.fn();
  render({ queuedMessages: [{ id: "q1", text: "下一条" }], onRemoveQueued: () => {}, queuePaused: true, onResumeQueue });
  const notice = document.querySelector('[aria-label="排队消息"] [role="alert"]');
  expect(notice?.textContent).toContain("已暂停 1 条排队消息");
  expect(notice?.className).toContain("text-accent-warning");
  const resume = [...document.querySelectorAll("button")].find((button) => button.textContent === "继续发送")!;
  act(() => resume.click());
  expect(onResumeQueue).toHaveBeenCalledOnce();
});

test("未提供排队能力时运行中仍锁定输入区", () => {
  render({ busy: true });
  expect(editable()).toBe("false");
});

test("问卷待答时即使可排队也锁定输入区", () => {
  render({
    busy: false,
    onRemoveQueued: () => {},
    pendingAskUser: { id: "ask1", runId: "r1", request: { questions: [] } } as unknown as AgentPanelProps["pendingAskUser"],
  });
  expect(editable()).toBe("false");
});

/** @vitest-environment jsdom */

// 内联决策卡（审批/问卷）卸载后焦点落回 body 是键盘/读屏用户的实际痛点：
// 焦点应归还输入区；只在焦点确实丢失时归还，输入区锁定时延后到解锁。

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";

import { AgentPanel } from "./agent-panel";
import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// TipTap 的 focus 命令用 requestAnimationFrame 延迟落焦；测试里同步执行，断言才看得到 activeElement。
const raf = globalThis.requestAnimationFrame;
beforeAll(() => {
  globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  }) as typeof requestAnimationFrame;
});
afterAll(() => {
  globalThis.requestAnimationFrame = raf;
});

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

const preview: AgentOperationPreview = {
  id: "pv1",
  text: "加一个分镜",
  operations: [],
  status: "pending",
  createdAt: "2026-10-18T00:00:00Z",
};

type Overrides = { preview?: AgentOperationPreview | null; busy?: boolean };

function rerender(overrides: Overrides) {
  act(() => root?.render(
    <AgentPanel
      messages={[]}
      preview={null}
      canUndo={false}
      onSubmit={() => {}}
      onApply={() => {}}
      onCancel={() => {}}
      onUndo={() => {}}
      {...overrides}
    />,
  ));
}

function render(overrides: Overrides) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  rerender(overrides);
}

function composer(): Element | null {
  return document.querySelector("[contenteditable]");
}

test("审批卡卸载且输入区解锁后，焦点归还输入区", () => {
  render({ preview });
  expect(document.activeElement).not.toBe(composer());
  rerender({ preview: null });
  expect(document.activeElement).toBe(composer());
});

test("焦点已被用户移到别处时不抢", () => {
  render({ preview });
  const other = document.createElement("button");
  document.body.append(other);
  other.focus();
  rerender({ preview: null });
  expect(document.activeElement).toBe(other);
  other.remove();
});

test("输入区锁定期间不聚焦，解锁后归还", () => {
  render({ preview });
  rerender({ preview: null, busy: true });
  expect(document.activeElement).not.toBe(composer());
  rerender({ preview: null, busy: false });
  expect(document.activeElement).toBe(composer());
});

test("无决策卡时挂载不主动聚焦", () => {
  render({});
  expect(document.activeElement).not.toBe(composer());
});

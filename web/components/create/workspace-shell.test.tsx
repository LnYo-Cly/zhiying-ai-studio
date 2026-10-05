/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { WorkspaceShell } from "./workspace-shell";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

const noop = () => {};

function renderShell(leftOpen: boolean, onToggleLeft = vi.fn(), onToggleAgent = vi.fn()) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const props = {
    view: "workflow" as const,
    onViewChange: noop,
    projectTitle: "测试项目",
    onProjectTitleChange: noop,
    leftPanel: <div data-test-left-panel-content>面板内容</div>,
    leftRail: <button type="button" data-test-rail-button>轨按钮</button>,
    canvas: <div data-test-canvas>画布</div>,
    agentPanel: <div>Agent</div>,
    leftOpen,
    agentOpen: false,
    onToggleLeft,
    onToggleAgent,
    mobileLeftOpen: false,
    mobileAgentOpen: false,
    onCloseMobileLeft: noop,
    onCloseMobileAgent: noop,
    persistenceLabel: "已保存",
    projectId: "prj_test",
    onExportWorkflow: noop,
    onClearCanvas: noop,
    onOpenHistory: noop,
    commentMode: false,
    onToggleCommentMode: noop,
  };
  act(() => root?.render(<WorkspaceShell {...props} />));
  return props;
}

function pointerdown(target: Element | Document) {
  act(() => {
    (target as Element).dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  });
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("D3：面板展开时 pointerdown 落在画布等面板/窄轨之外 → 关闭", () => {
  const { onToggleLeft } = renderShell(true);
  pointerdown(host!.querySelector("[data-test-canvas]")!);
  expect(onToggleLeft).toHaveBeenCalledTimes(1);
});

test("D3：pointerdown 落在面板内部 → 不关闭", () => {
  const { onToggleLeft } = renderShell(true);
  pointerdown(host!.querySelector("[data-test-left-panel-content]")!);
  expect(onToggleLeft).not.toHaveBeenCalled();
});

test("D3：pointerdown 落在左缘窄轨 → 不关闭（窄轨自己处理 tab 开关）", () => {
  const { onToggleLeft } = renderShell(true);
  pointerdown(host!.querySelector("[data-test-rail-button]")!);
  expect(onToggleLeft).not.toHaveBeenCalled();
});

test("D3：面板关闭时不挂监听——外部 pointerdown 不触发回调", () => {
  const { onToggleLeft } = renderShell(false);
  pointerdown(document.body);
  expect(onToggleLeft).not.toHaveBeenCalled();
});

test("顶栏常驻 Agent 开关：空画布可见且点击触发 onToggleAgent", () => {
  const { onToggleAgent } = renderShell(false);
  const toggle = host!.querySelector<HTMLButtonElement>("[data-agent-toggle]");
  expect(toggle).not.toBeNull();
  expect(toggle!.getAttribute("aria-label")).toBe("打开 Agent 面板");
  act(() => toggle!.click());
  expect(onToggleAgent).toHaveBeenCalledTimes(1);
});

test("D3：面板拥有的 Portal 浮层内 pointerdown → 不关闭（侧栏菜单可点）", () => {
  const { onToggleLeft } = renderShell(true);
  // 真实场景：DropdownMenu 挂到 body，DOM 上不在面板内，只带归属标记。
  const portal = document.createElement("div");
  portal.setAttribute("data-left-panel-overlay", "");
  const item = document.createElement("button");
  portal.appendChild(item);
  document.body.appendChild(portal);
  pointerdown(item);
  expect(onToggleLeft).not.toHaveBeenCalled();
  portal.remove();
});

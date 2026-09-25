/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { WorkspaceShell } from "./workspace-shell";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

const noop = () => {};

function renderShell(leftOpen: boolean, onToggleLeft = vi.fn()) {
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
    onToggleAgent: noop,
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

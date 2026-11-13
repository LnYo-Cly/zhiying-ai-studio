/** @vitest-environment jsdom */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { CanvasFocusBar } from "./canvas-focus-bar";
import { useCanvasFocus } from "./use-canvas-focus";
import { useCanvasModes } from "./use-canvas-modes";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const NODE_A = "node_a" as WorkflowNodeId;
const NODE_B = "node_b" as WorkflowNodeId;

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
});

function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(node));
  return container;
}

/** 用真实 hook 组合出工作区的最小切片：viewport class、节点卡 data-selected、专注条。 */
function Harness({ selected, fit }: { selected: WorkflowNodeId | null; fit: (target: readonly WorkflowNodeId[]) => void }) {
  const focus = useCanvasFocus({ fitCanvas: fit, selectedNodeId: selected });
  const { modeClassName } = useCanvasModes({ moveToolActive: false, panDraft: null, dragDraft: null, multiDragDraft: null, focus: Boolean(focus.focusNodeId) });
  return (
    <>
      <div data-canvas-viewport className={modeClassName}>
        <div data-node-card data-node-id={NODE_A} data-selected={String(selected === NODE_A)} />
        <div data-node-card data-node-id={NODE_B} data-selected={String(selected === NODE_B)} />
      </div>
      <button type="button" aria-label="进入专注" onClick={() => focus.enterFocus(NODE_A)}>专注</button>
      {focus.focusNodeId ? <CanvasFocusBar title={focus.focusNodeId} onExit={focus.exitFocus} /> : null}
    </>
  );
}

function viewport(host: HTMLElement) {
  return host.querySelector<HTMLElement>("[data-canvas-viewport]")!;
}

function pressEscape() {
  act(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
}

test("进入专注：viewport 挂 mode-focus，画布框住专注节点，专注条给出对象与出口", () => {
  const fit = vi.fn();
  const host = render(<Harness selected={NODE_A} fit={fit} />);
  expect(viewport(host).className).toBe("");

  act(() => host.querySelector<HTMLButtonElement>('[aria-label="进入专注"]')!.click());

  expect(fit).toHaveBeenCalledWith([NODE_A]);
  expect(viewport(host).className).toBe("mode-focus");
  expect(host.querySelector("[data-canvas-focus-bar]")).toBeTruthy();
  expect(host.querySelector("[data-focus-target]")!.textContent).toBe(NODE_A);
  expect(host.querySelector('[aria-label="退出专注模式"]')).toBeTruthy();
});

test("非专注节点带变暗标记：data-selected=false 且 globals.css 有对应 .mode-focus 规则", () => {
  const fit = vi.fn();
  const host = render(<Harness selected={NODE_A} fit={fit} />);
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="进入专注"]')!.click());

  expect(host.querySelector<HTMLElement>(`[data-node-id="${NODE_A}"]`)!.dataset.selected).toBe("true");
  expect(host.querySelector<HTMLElement>(`[data-node-id="${NODE_B}"]`)!.dataset.selected).toBe("false");

  // 变暗是 CSS 的活：viewport 的 mode-focus + 节点卡 data-selected 组合，不逐节点算 JS。
  const css = readFileSync(resolve(process.cwd(), "app/globals.css"), "utf8");
  expect(css).toContain('[data-canvas-viewport].mode-focus [data-node-card][data-selected="false"]');
});

test("Esc 退出专注，且不穿透到画布键盘 hook 的 Escape 级联", () => {
  const fit = vi.fn();
  const host = render(<Harness selected={NODE_A} fit={fit} />);
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="进入专注"]')!.click());
  const canvasCascade = vi.fn();
  window.addEventListener("keydown", canvasCascade);

  pressEscape();

  expect(host.querySelector("[data-canvas-focus-bar]")).toBeNull();
  expect(viewport(host).className).toBe("");
  expect(canvasCascade).not.toHaveBeenCalled();
  window.removeEventListener("keydown", canvasCascade);
});

test("按钮退出专注", () => {
  const fit = vi.fn();
  const host = render(<Harness selected={NODE_A} fit={fit} />);
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="进入专注"]')!.click());

  act(() => host.querySelector<HTMLButtonElement>('[aria-label="退出专注模式"]')!.click());

  expect(host.querySelector("[data-canvas-focus-bar]")).toBeNull();
  expect(viewport(host).className).toBe("");
});

test("专注态跟随选中：点另一张卡即换专注对象并重新取景", () => {
  const fit = vi.fn();
  const host = render(<Harness selected={NODE_A} fit={fit} />);
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="进入专注"]')!.click());

  act(() => root!.render(<Harness selected={NODE_B} fit={fit} />));

  expect(fit).toHaveBeenLastCalledWith([NODE_B]);
  expect(host.querySelector("[data-focus-target]")!.textContent).toBe(NODE_B);
  expect(viewport(host).className).toBe("mode-focus");
});

test("清空选中即退出专注：专注对象必须仍是当前选中的那张卡", () => {
  const fit = vi.fn();
  render(<Harness selected={NODE_A} fit={fit} />);
  act(() => container!.querySelector<HTMLButtonElement>('[aria-label="进入专注"]')!.click());

  act(() => root!.render(<Harness selected={null} fit={fit} />));

  expect(container!.querySelector("[data-canvas-focus-bar]")).toBeNull();
  expect(viewport(container!)).toBeTruthy();
  expect(viewport(container!).className).toBe("");
});

test("编辑态里的 Esc 不劫持：输入框内的取消不吃掉专注", () => {
  const fit = vi.fn();
  const host = render(<Harness selected={NODE_A} fit={fit} />);
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="进入专注"]')!.click());
  const input = document.createElement("input");
  document.body.append(input);

  act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });

  expect(host.querySelector("[data-canvas-focus-bar]")).toBeTruthy();
  input.remove();
});

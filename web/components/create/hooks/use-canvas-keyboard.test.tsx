/** @vitest-environment jsdom */

import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { useCanvasKeyboard } from "./use-canvas-keyboard";
import type { WorkspaceView } from "../workspace-shell";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
});

function pressKey(init: KeyboardEventInit) {
  act(() => { window.dispatchEvent(new KeyboardEvent("keydown", init)); });
}

type PanelState = { leftOpen: boolean; canvasPanel: null | "shortcuts" | "history" };

/** 最小装配：真 state 只留级联相关的面板位，其余动作全 stub。 */
function mountKeyboard(workspaceView: WorkspaceView = "workflow") {
  const state: { current: PanelState | null } = { current: null };
  const spies = {
    setCanvasPanel: vi.fn(), setLeftOpen: vi.fn(), clearWorkspaceSelection: vi.fn(),
    undoCanvasOp: vi.fn(), redoCanvasOp: vi.fn(),
    organizeCanvas: vi.fn(), resetCanvasZoom: vi.fn(), fitCanvas: vi.fn(),
  };

  function Harness() {
    const [canvasPanel, setCanvasPanelState] = useState<PanelState["canvasPanel"]>("shortcuts");
    const [leftOpen, setLeftOpenState] = useState(true);
    state.current = { canvasPanel, leftOpen };
    useCanvasKeyboard({
      workspaceView,
      richTextNodeId: null,
      editingTextNodeId: null,
      connectionDraft: null,
      menuOpen: false,
      zoomMenuOpen: false,
      canvasPanel,
      leftOpen,
      setConnectionDraft: vi.fn(),
      setConnectionPreview: vi.fn(),
      setMenuOpen: vi.fn(),
      setMenuAnchorNodeId: vi.fn(),
      setMenuPosition: vi.fn(),
      setZoomMenuOpen: vi.fn(),
      setCanvasPanel: (value) => { spies.setCanvasPanel(value); setCanvasPanelState(value); },
      setLeftOpen: (value) => { spies.setLeftOpen(value); setLeftOpenState(value); },
      setEditingTextNodeId: vi.fn(),
      closeRichTextEdit: vi.fn(),
      clearWorkspaceSelection: spies.clearWorkspaceSelection,
      deleteSelection: () => false,
      undoCanvasOp: spies.undoCanvasOp,
      redoCanvasOp: spies.redoCanvasOp,
      organizeCanvas: spies.organizeCanvas,
      resetCanvasZoom: spies.resetCanvasZoom,
      fitCanvas: spies.fitCanvas,
      selectAll: vi.fn(),
      nudge: vi.fn(),
      copySelection: vi.fn(),
      pasteClipboard: vi.fn(),
      duplicateSelection: vi.fn(),
      toggleGroup: vi.fn(),
      setMoveToolActive: vi.fn(),
      followNodeId: null,
      setFollowNodeId: vi.fn(),
      spacePressedRef: useRef(false),
    });
    return null;
  }

  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness />));
  return { state, spies };
}

test("Escape 级联：canvasPanel 优先于左浮层，逐项关闭", () => {
  const { state, spies } = mountKeyboard();

  // 第一次 Escape：shortcuts 面板先关，左浮层保持开。
  pressKey({ key: "Escape" });
  expect(spies.setCanvasPanel).toHaveBeenCalledWith(null);
  expect(spies.setLeftOpen).not.toHaveBeenCalled();
  expect(state.current?.leftOpen).toBe(true);

  // 第二次 Escape：级联落到 leftOpen → 左浮层关闭。
  pressKey({ key: "Escape" });
  expect(spies.setLeftOpen).toHaveBeenCalledWith(false);
  expect(state.current?.leftOpen).toBe(false);
});

test("Escape 级联兜底：无面板/浮层时清选区", () => {
  const { state, spies } = mountKeyboard();
  pressKey({ key: "Escape" }); // 关 canvasPanel
  pressKey({ key: "Escape" }); // 关 leftOpen
  expect(state.current).toEqual({ canvasPanel: null, leftOpen: false });

  pressKey({ key: "Escape" });
  expect(spies.clearWorkspaceSelection).toHaveBeenCalledTimes(1);
});

test("Ctrl+Shift+Z 仍走 redo（死代码删除后唯一路径）", () => {
  const { spies } = mountKeyboard();
  pressKey({ key: "z", ctrlKey: true, shiftKey: true });
  expect(spies.redoCanvasOp).toHaveBeenCalledTimes(1);
  pressKey({ key: "z", ctrlKey: true });
  expect(spies.undoCanvasOp).toHaveBeenCalledTimes(1);
});

test("视口缩放快捷键：Ctrl/Cmd+0、+1 恢复 100%，+2 适配全部", () => {
  const { spies } = mountKeyboard();
  pressKey({ key: "0", ctrlKey: true });
  expect(spies.resetCanvasZoom).toHaveBeenCalledTimes(1);
  pressKey({ key: "1", metaKey: true });
  expect(spies.resetCanvasZoom).toHaveBeenCalledTimes(2);
  pressKey({ key: "1", ctrlKey: true });
  expect(spies.resetCanvasZoom).toHaveBeenCalledTimes(3);
  pressKey({ key: "2", ctrlKey: true });
  expect(spies.fitCanvas).toHaveBeenCalledTimes(1);
  expect(spies.organizeCanvas).not.toHaveBeenCalled();
});

test("旧裸键全部释放：0/1/2/3、Shift+1 均不再触发视口动作", () => {
  const { spies } = mountKeyboard();
  pressKey({ key: "0" });
  pressKey({ key: "1" });
  pressKey({ key: "2" });
  pressKey({ key: "3" });
  pressKey({ key: "1", shiftKey: true });
  expect(spies.resetCanvasZoom).not.toHaveBeenCalled();
  expect(spies.fitCanvas).not.toHaveBeenCalled();
  expect(spies.organizeCanvas).not.toHaveBeenCalled();
});

test("Ctrl/Cmd+3 适配选中：把可见选中节点卡 id 交给 fitCanvas", () => {
  const { spies } = mountKeyboard();
  const viewport = document.createElement("div");
  viewport.setAttribute("data-canvas-viewport", "");
  const selected = document.createElement("div");
  selected.setAttribute("data-node-card", "");
  selected.setAttribute("data-node-id", "n_sel");
  selected.setAttribute("data-selected", "true");
  const idle = document.createElement("div");
  idle.setAttribute("data-node-card", "");
  idle.setAttribute("data-node-id", "n_idle");
  idle.setAttribute("data-selected", "false");
  viewport.append(selected, idle);
  document.body.append(viewport);
  try {
    pressKey({ key: "3", ctrlKey: true });
    expect(spies.fitCanvas).toHaveBeenCalledWith(["n_sel"]);
    pressKey({ key: "3", metaKey: true });
    expect(spies.fitCanvas).toHaveBeenLastCalledWith(["n_sel"]);
    expect(spies.resetCanvasZoom).not.toHaveBeenCalled();
  } finally {
    viewport.remove();
  }
});

test("Ctrl+3 无可见选中时回落适配全部（fitCanvas 无参）", () => {
  const { spies } = mountKeyboard();
  pressKey({ key: "3", ctrlKey: true });
  expect(spies.fitCanvas).toHaveBeenCalledWith(undefined);
});

test("Ctrl+3 在弹层内不穿透", () => {
  const { spies } = mountKeyboard();
  const menu = document.createElement("div");
  menu.setAttribute("data-menu", "");
  const item = document.createElement("button");
  menu.append(item);
  document.body.append(menu);
  try {
    act(() => { item.dispatchEvent(new KeyboardEvent("keydown", { key: "3", ctrlKey: true, bubbles: true })); });
    act(() => { item.dispatchEvent(new KeyboardEvent("keydown", { key: "0", ctrlKey: true, bubbles: true })); });
    expect(spies.fitCanvas).not.toHaveBeenCalled();
    expect(spies.resetCanvasZoom).not.toHaveBeenCalled();
  } finally {
    menu.remove();
  }
});

test("视口快捷键不吃带额外修饰键的组合", () => {
  const { spies } = mountKeyboard();
  pressKey({ key: "0", ctrlKey: true, shiftKey: true });
  pressKey({ key: "2", ctrlKey: true, altKey: true });
  expect(spies.resetCanvasZoom).not.toHaveBeenCalled();
  expect(spies.fitCanvas).not.toHaveBeenCalled();
});

test("输入态不触发视口快捷键", () => {
  const { spies } = mountKeyboard();
  const input = document.createElement("input");
  document.body.append(input);
  act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "0", ctrlKey: true, bubbles: true })); });
  act(() => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "2", ctrlKey: true, bubbles: true })); });
  input.remove();
  expect(spies.resetCanvasZoom).not.toHaveBeenCalled();
  expect(spies.fitCanvas).not.toHaveBeenCalled();
});

test("非 workflow 视图不触发视口快捷键", () => {
  const { spies } = mountKeyboard("storyboard");
  pressKey({ key: "0", ctrlKey: true });
  pressKey({ key: "2", metaKey: true });
  expect(spies.resetCanvasZoom).not.toHaveBeenCalled();
  expect(spies.fitCanvas).not.toHaveBeenCalled();
});

test("整理画布保留 Alt+Shift+F 单一路径", () => {
  const { spies } = mountKeyboard();
  pressKey({ key: "f", altKey: true, shiftKey: true });
  expect(spies.organizeCanvas).toHaveBeenCalledTimes(1);
});

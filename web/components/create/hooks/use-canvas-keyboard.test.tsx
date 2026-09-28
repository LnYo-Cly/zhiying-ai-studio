/** @vitest-environment jsdom */

import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { useCanvasKeyboard } from "./use-canvas-keyboard";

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
function mountKeyboard() {
  const state: { current: PanelState | null } = { current: null };
  const spies = {
    setCanvasPanel: vi.fn(), setLeftOpen: vi.fn(), clearWorkspaceSelection: vi.fn(),
    undoCanvasOp: vi.fn(), redoCanvasOp: vi.fn(), setBanner: vi.fn(),
  };

  function Harness() {
    const [canvasPanel, setCanvasPanelState] = useState<PanelState["canvasPanel"]>("shortcuts");
    const [leftOpen, setLeftOpenState] = useState(true);
    state.current = { canvasPanel, leftOpen };
    useCanvasKeyboard({
      workspaceView: "workflow",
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
      setBanner: spies.setBanner,
      closeRichTextEdit: vi.fn(),
      clearWorkspaceSelection: spies.clearWorkspaceSelection,
      deleteSelection: () => false,
      undoCanvasOp: spies.undoCanvasOp,
      redoCanvasOp: spies.redoCanvasOp,
      organizeCanvas: vi.fn(),
      resetCanvasZoom: vi.fn(),
      fitCanvas: vi.fn(),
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

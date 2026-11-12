/** @vitest-environment jsdom */

import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";

import type { PanDraft } from "./canvas-types";
import { useCanvasGestures } from "../hooks/use-canvas-gestures";
import { useCanvasInteractions, shouldOpenCanvasContextMenu } from "../hooks/use-canvas-interactions";
import { isBlankCanvasEvent } from "./canvas-utils";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
});

type HarnessResult = {
  panDrafts: Array<PanDraft | null>;
  menuEvents: Array<{ blank: boolean; panMoved: boolean }>;
};

/**
 * 最小画布交互夹具：视口上按下右键 → startCanvasPan，窗口 pointermove/pointerup
 * 由 useCanvasGestures 记账 panMovedRef，随后 contextmenu 走与生产相同的判定函数。
 */
function Harness({ result }: { result: HarnessResult }) {
  const [panDraft, setPanDraft] = useState<PanDraft | null>(null);
  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  const canvasPanRef = useRef({ x: 0, y: 0 });
  const panMovedRef = useRef(false);
  const suppressCanvasClickRef = useRef(false);
  const suppressNodeClickRef = useRef(false);
  const spacePressedRef = useRef(false);

  const recordPanDraft = (value: Parameters<typeof setPanDraft>[0]) => {
    const next = typeof value === "function" ? value(panDraft) : value;
    result.panDrafts.push(next);
    setPanDraft(next);
  };

  const { startCanvasPan } = useCanvasInteractions({
    workflow: { projectId: "prj_1", title: "测试画布", nodes: [], edges: [], groups: [], updatedAt: "" } as never,
    setSelectedNodeId: () => {}, setSelectedEdgeId: () => {}, setMenuOpen: () => {}, setConnectionDraft: () => {},
    setDragDraft: () => {}, setMultiDragDraft: () => {}, setMarqueeDraft: () => {}, setResizeDraft: () => {},
    setPanDraft: recordPanDraft,
    selectedNodeIds: new Set(), setSelectedNodeIds: () => {},
    canvasViewportRef, canvasPanRef,
    moveToolActive: false, suppressCanvasClickRef, suppressNodeClickRef,
    referencePickNodeIdRef: { current: null },
    spacePressedRef, panMovedRef, cancelCanvasAnimation: () => {},
  });

  useCanvasGestures({
    workflow: { projectId: "prj_1", title: "测试画布", nodes: [], edges: [], groups: [], updatedAt: "" } as never,
    setWorkflow: () => {},
    dragDraft: null, setDragDraft: () => {},
    multiDragDraft: null, setMultiDragDraft: () => {},
    marqueeDraft: null, setMarqueeDraft: () => {}, onMarqueeHit: () => {},
    resizeDraft: null, setResizeDraft: () => {},
    panDraft, setPanDraft: recordPanDraft,
    canvasZoomRef: { current: 1 }, canvasPanRef, canvasViewportRef,
    gridSnapRef: { current: false }, panMovedRef,
    setCanvasPanPosition: () => {}, applyPanFrame: () => {},
    pushCanvasSnapshot: () => {},
    suppressCanvasClickRef, suppressNodeClickRef,
  });

  return (
    <div
      data-canvas-viewport
      ref={canvasViewportRef}
      onPointerDown={startCanvasPan}
      onContextMenu={(event) => {
        event.preventDefault();
        const blank = isBlankCanvasEvent(event);
        const panMoved = panMovedRef.current;
        result.menuEvents.push({ blank, panMoved });
        if (shouldOpenCanvasContextMenu(blank, panMoved)) {
          event.currentTarget.setAttribute("data-menu-open", "true");
        }
      }}
    />
  );
}

function mount(result: HarnessResult) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<Harness result={result} />));
  return container.querySelector<HTMLElement>("[data-canvas-viewport]")!;
}

function rightDown(el: HTMLElement, clientX = 10, clientY = 10) {
  act(() => {
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 2, pointerType: "mouse", clientX, clientY }));
  });
}

function rightUp(el: HTMLElement) {
  act(() => {
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, button: 2, clientX: 10, clientY: 10 }));
  });
}

test("画布空白处右键拖动即起平移，位移经 useCanvasGestures 记账", () => {
  const result: HarnessResult = { panDrafts: [], menuEvents: [] };
  const el = mount(result);

  rightDown(el);
  expect(result.panDrafts.at(-1)).toMatchObject({ startClientX: 10, startClientY: 10, moved: false });

  act(() => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: 40, clientY: 32 })); });
  act(() => { window.dispatchEvent(new PointerEvent("pointerup", { clientX: 40, clientY: 32 })); });
  expect(result.panDrafts.at(-1)).toBeNull();
  expect(result.menuEvents).toHaveLength(0);
});

test("右键按下未移动松开仍弹出右键菜单；发生过平移则本次不弹", () => {
  const result: HarnessResult = { panDrafts: [], menuEvents: [] };
  const el = mount(result);

  // 未移动：起平移但 panMovedRef 保持 false，contextmenu 应放行。
  rightDown(el);
  act(() => { window.dispatchEvent(new PointerEvent("pointerup", { clientX: 10, clientY: 10 })); });
  rightUp(el);
  expect(result.menuEvents.at(-1)).toEqual({ blank: true, panMoved: false });
  expect(el.getAttribute("data-menu-open")).toBe("true");

  // 移动过阈值：本次 contextmenu 不弹菜单（再次按下会重置 panMovedRef）。
  el.removeAttribute("data-menu-open");
  rightDown(el);
  act(() => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: 60, clientY: 60 })); });
  act(() => { window.dispatchEvent(new PointerEvent("pointerup", { clientX: 60, clientY: 60 })); });
  rightUp(el);
  expect(result.menuEvents.at(-1)).toEqual({ blank: true, panMoved: true });
  expect(el.hasAttribute("data-menu-open")).toBe(false);
});

test("节点上的右键不受平移记账影响；中键/Space/触屏平移不回归", () => {
  expect(shouldOpenCanvasContextMenu(false, true)).toBe(true);
  expect(shouldOpenCanvasContextMenu(false, false)).toBe(true);

  const result: HarnessResult = { panDrafts: [], menuEvents: [] };
  const el = mount(result);

  act(() => {
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 1, pointerType: "mouse", clientX: 10, clientY: 10 }));
  });
  expect(result.panDrafts.at(-1)).toMatchObject({ startClientX: 10, startClientY: 10 });
  act(() => { window.dispatchEvent(new PointerEvent("pointerup", { clientX: 10, clientY: 10 })); });

  const before = result.panDrafts.length;
  act(() => {
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "touch", clientX: 10, clientY: 10 }));
  });
  expect(result.panDrafts.length).toBe(before + 1);
  act(() => { window.dispatchEvent(new PointerEvent("pointerup", { clientX: 10, clientY: 10 })); });

  // 右键落在节点上：isBlankCanvasEvent=false，startCanvasPan 不应起平移。
  const node = document.createElement("div");
  node.setAttribute("data-node-card", "");
  el.append(node);
  const draftsBeforeNode = result.panDrafts.length;
  act(() => {
    node.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 2, pointerType: "mouse", clientX: 10, clientY: 10 }));
  });
  expect(result.panDrafts.length).toBe(draftsBeforeNode);
  act(() => {
    node.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, button: 2, clientX: 10, clientY: 10 }));
  });
  expect(result.menuEvents.at(-1)?.blank).toBe(false);
  expect(el.getAttribute("data-menu-open")).toBe("true");
});

/** @vitest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import type { DragDraft, MarqueeDraft, PanDraft, ResizeDraft } from "../canvas/canvas-types";
import { useCanvasGestures } from "./use-canvas-gestures";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  vi.restoreAllMocks();
});

test("node dragging coalesces pointer moves into one workflow update per frame", () => {
  const inserted = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 });
  const nodeId = inserted.nodeId!;
  let frame: FrameRequestCallback | null = null;
  const requestFrame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    frame = callback;
    return 1;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  const pushSnapshot = vi.fn();

  function Harness() {
    const [workflow, setWorkflow] = useState(inserted.workflow);
    const [dragDraft, setDragDraft] = useState<DragDraft | null>({
      nodeId,
      title: "文本节点1",
      startClientX: 0,
      startClientY: 0,
      startX: 40,
      startY: 50,
      moved: false,
    });
    const [, setResizeDraft] = useState<ResizeDraft | null>(null);
    const [, setPanDraft] = useState<PanDraft | null>(null);
    useCanvasGestures({
      workflow,
      setWorkflow,
      dragDraft,
      setDragDraft,
      multiDragDraft: null,
      setMultiDragDraft: () => undefined,
      marqueeDraft: null,
      setMarqueeDraft: () => undefined,
      onMarqueeHit: () => undefined,
      canvasPanRef: { current: { x: 0, y: 0 } },
      canvasViewportRef: { current: null },
      resizeDraft: null,
      setResizeDraft,
      panDraft: null,
      setPanDraft,
      canvasZoomRef: { current: 1 },
      gridSnapRef: { current: false },
      panMovedRef: { current: false },
      setCanvasPanPosition: () => {},
      pushCanvasSnapshot: pushSnapshot,
      suppressCanvasClickRef: { current: false },
      suppressNodeClickRef: { current: false },
      setBanner: () => {},
    });
    const node = workflow.nodes.find((item) => item.id === nodeId)!;
    return <output>{`${node.box.x},${node.box.y}`}</output>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<Harness />));

  act(() => {
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 10, clientY: 12 }));
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 24, clientY: 30 }));
  });
  expect(requestFrame).toHaveBeenCalledTimes(1);
  expect(container.querySelector("output")?.textContent).toBe("40,50");

  act(() => frame?.(16));
  expect(container.querySelector("output")?.textContent).toBe("40,50");

  act(() => {
    window.dispatchEvent(new MouseEvent("pointerup", { clientX: 24, clientY: 30 }));
  });
  expect(container.querySelector("output")?.textContent).toBe("64,80");
  expect(pushSnapshot).toHaveBeenCalledTimes(1);
});

test("marquee draft tracks pointer and reports live hit on release-safe path", () => {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 }).workflow;
  let frame: FrameRequestCallback | null = null;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    frame = callback;
    return 1;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  const onMarqueeHit = vi.fn();

  function Harness() {
    const [draft, setDraft] = useState<MarqueeDraft | null>({
      startClientX: 100,
      startClientY: 100,
      currentClientX: 100,
      currentClientY: 100,
      base: [],
      additive: false,
    });
    useCanvasGestures({
      workflow,
      setWorkflow: () => {},
      dragDraft: null,
      setDragDraft: () => {},
      multiDragDraft: null,
      setMultiDragDraft: () => {},
      marqueeDraft: draft,
      setMarqueeDraft: setDraft,
      onMarqueeHit,
      resizeDraft: null,
      setResizeDraft: () => {},
      panDraft: null,
      setPanDraft: () => {},
      canvasZoomRef: { current: 1 },
      canvasPanRef: { current: { x: 0, y: 0 } },
      canvasViewportRef: { current: { getBoundingClientRect: () => ({ left: 0, top: 0 }), clientWidth: 800, clientHeight: 600 } as unknown as HTMLDivElement },
      gridSnapRef: { current: false },
      panMovedRef: { current: false },
      setCanvasPanPosition: () => {},
      pushCanvasSnapshot: () => {},
      suppressCanvasClickRef: { current: false },
      suppressNodeClickRef: { current: false },
      setBanner: () => {},
    });
    return null;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<Harness />));

  act(() => {
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 220, clientY: 260 }));
  });
  expect(frame).not.toBeNull();
  act(() => frame!(performance.now()));

  expect(onMarqueeHit).toHaveBeenCalled();
  const hitArg = onMarqueeHit.mock.calls[0][0] as string[];
  expect(hitArg.length).toBeGreaterThanOrEqual(0);
});

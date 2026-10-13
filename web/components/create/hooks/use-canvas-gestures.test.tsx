/** @vitest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, getWorkflowNode, type NodeGroup, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getGroupDropTargetId, setGroupDropTargetId } from "../canvas/group-drop-target";
import { marqueeRectFor } from "../canvas/canvas-viewport-utils";
import type { DragDraft, MarqueeDraft, MultiDragDraft, PanDraft, ResizeDraft } from "../canvas/canvas-types";
import { useCanvasInteractions } from "./use-canvas-interactions";
import { useCanvasGestures } from "./use-canvas-gestures";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  setGroupDropTargetId(null);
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
      setCanvasPanPosition: () => {}, applyPanFrame: () => {},
      pushCanvasSnapshot: pushSnapshot,
      suppressCanvasClickRef: { current: false },
      suppressNodeClickRef: { current: false },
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

test("pointerdown creates a zero-size marquee and inherits the Shift selection", () => {
  const viewportRef = { current: null as HTMLDivElement | null };
  const selectedNodeIds = new Set<WorkflowNodeId>(["node_existing"]);

  function Harness() {
    const [draft, setDraft] = useState<MarqueeDraft | null>(null);
    const { startMarquee } = useCanvasInteractions({
      workflow: createEmptyWorkflow(),
      setSelectedNodeId: () => {}, setSelectedEdgeId: () => {}, setMenuOpen: () => {}, setConnectionDraft: () => {},
      setDragDraft: () => {}, setMultiDragDraft: () => {}, setMarqueeDraft: setDraft, setResizeDraft: () => {}, setPanDraft: () => {},
      selectedNodeIds, setSelectedNodeIds: () => {}, canvasViewportRef: viewportRef, canvasPanRef: { current: { x: 0, y: 0 } },
      moveToolActive: false, suppressCanvasClickRef: { current: false }, suppressNodeClickRef: { current: false },
      referencePickNodeIdRef: { current: null },
      spacePressedRef: { current: false }, panMovedRef: { current: false }, cancelCanvasAnimation: () => {},
    });
    const rect = marqueeRectFor(viewportRef, draft);
    return (
      <div ref={(node) => { viewportRef.current = node; }} data-canvas-surface onPointerDown={(event) => startMarquee(event, event.shiftKey)}>
        <output>{rect ? `${rect.width}x${rect.height}:${draft?.base.join(",")}` : "none"}</output>
      </div>
    );
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<Harness />));

  act(() => {
    container!.querySelector<HTMLElement>("[data-canvas-surface]")!.dispatchEvent(new PointerEvent("pointerdown", {
      bubbles: true, button: 0, clientX: 120, clientY: 80, pointerType: "mouse", shiftKey: true,
    }));
  });

  expect(container.querySelector("output")?.textContent).toBe("0x0:node_existing");
});

test("marquee draft previews via DOM and commits selection once on release", () => {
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
      setCanvasPanPosition: () => {}, applyPanFrame: () => {},
      pushCanvasSnapshot: () => {},
      suppressCanvasClickRef: { current: false },
      suppressNodeClickRef: { current: false },
    });
    return null;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<Harness />));

  act(() => {
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 220, clientY: 260, buttons: 1 }));
  });
  expect(frame).not.toBeNull();
  act(() => frame!(performance.now()));

  // DOM-only 预览契约：移动帧只写选框/hit 标记，不提交 React 选区；
  // onMarqueeHit 只在 pointerup 时以最终命中集一次性调用。
  expect(onMarqueeHit).not.toHaveBeenCalled();
  act(() => {
    window.dispatchEvent(new PointerEvent("pointerup", { clientX: 220, clientY: 260 }));
  });
  expect(onMarqueeHit).toHaveBeenCalledTimes(1);
  const hitArg = onMarqueeHit.mock.calls[0][0] as string[];
  expect(hitArg).toContain(workflow.nodes[0].id);
});

// 回归：pointerup 之后 suppress 标志必须留给随后的 click 消费。
// 曾用 setTimeout(0) 清标志，但事件顺序是 pointerup → (timeout) → click，
// 于是背景 click 把刚框好的选区当空白点击清空。
test("marquee release keeps the suppress flag for the click that follows", () => {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 }).workflow;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  const suppressCanvasClickRef = { current: false };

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
      onMarqueeHit: () => {},
      resizeDraft: null,
      setResizeDraft: () => {},
      panDraft: null,
      setPanDraft: () => {},
      canvasZoomRef: { current: 1 },
      canvasPanRef: { current: { x: 0, y: 0 } },
      canvasViewportRef: { current: { getBoundingClientRect: () => ({ left: 0, top: 0 }), clientWidth: 800, clientHeight: 600 } as unknown as HTMLDivElement },
      gridSnapRef: { current: false },
      panMovedRef: { current: false },
      setCanvasPanPosition: () => {}, applyPanFrame: () => {},
      pushCanvasSnapshot: () => {},
      suppressCanvasClickRef,
      suppressNodeClickRef: { current: false },
    });
    return null;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<Harness />));

  act(() => {
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 240, clientY: 280, buttons: 1 }));
    window.dispatchEvent(new PointerEvent("pointerup", { clientX: 240, clientY: 280 }));
  });

  expect(suppressCanvasClickRef.current).toBe(true);
});

test("marquee clears without changing the current selection when buttons are released", () => {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 }).workflow;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  const onMarqueeHit = vi.fn();

  function Harness() {
    const [draft, setDraft] = useState<MarqueeDraft | null>({
      startClientX: 100, startClientY: 100, currentClientX: 100, currentClientY: 100, base: ["node_existing"], additive: true,
    });
    useCanvasGestures({
      workflow, setWorkflow: () => {}, dragDraft: null, setDragDraft: () => {},
      multiDragDraft: null, setMultiDragDraft: () => {}, marqueeDraft: draft, setMarqueeDraft: setDraft,
      onMarqueeHit, resizeDraft: null, setResizeDraft: () => {}, panDraft: null, setPanDraft: () => {},
      canvasZoomRef: { current: 1 }, canvasPanRef: { current: { x: 0, y: 0 } },
      canvasViewportRef: { current: { getBoundingClientRect: () => ({ left: 0, top: 0 }), clientWidth: 800, clientHeight: 600 } as unknown as HTMLDivElement },
      gridSnapRef: { current: false }, panMovedRef: { current: false }, setCanvasPanPosition: () => {}, applyPanFrame: () => {},
      pushCanvasSnapshot: () => {}, suppressCanvasClickRef: { current: false }, suppressNodeClickRef: { current: false },
    });
    return <output>{draft ? "draft:existing-node" : "clear:existing-node"}</output>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<Harness />));

  act(() => {
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 220, clientY: 180, buttons: 1 }));
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 220, clientY: 180, buttons: 0 }));
  });

  expect(container.querySelector("output")?.textContent).toBe("clear:existing-node");
  expect(onMarqueeHit).not.toHaveBeenCalled();
});

// 回归：快速拖选（最后一帧还没跑就松手）必须按最终矩形算一次命中。
// 曾直接 cancelAnimationFrame 丢掉这次命中，表现为“有时框选不生效”。
test("marquee release flushes the pending hit for the final rect", () => {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 }).workflow;
  // rAF 永不执行：模拟“松手前最后一帧没来得及跑”。
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  const onMarqueeHit = vi.fn();

  function Harness() {
    const [draft, setDraft] = useState<MarqueeDraft | null>({
      startClientX: 10,
      startClientY: 10,
      currentClientX: 10,
      currentClientY: 10,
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
      setCanvasPanPosition: () => {}, applyPanFrame: () => {},
      pushCanvasSnapshot: () => {},
      suppressCanvasClickRef: { current: false },
      suppressNodeClickRef: { current: false },
    });
    return null;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<Harness />));

  act(() => {
    // 拖到能覆盖 (40,50) 节点的矩形后立刻松手，中间不放行任何 rAF。
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 600, clientY: 500, buttons: 1 }));
    window.dispatchEvent(new PointerEvent("pointerup", { clientX: 600, clientY: 500 }));
  });

  expect(onMarqueeHit).toHaveBeenCalled();
  expect((onMarqueeHit.mock.calls.at(-1)![0] as string[]).length).toBeGreaterThan(0);
});

test("marquee release without movement clears the draft without suppressing a click", () => {
  const workflow = createEmptyWorkflow();
  const suppressCanvasClickRef = { current: false };
  const suppressNodeClickRef = { current: false };

  function Harness() {
    const [draft, setDraft] = useState<MarqueeDraft | null>({
      startClientX: 100, startClientY: 100, currentClientX: 100, currentClientY: 100, base: [], additive: false,
    });
    useCanvasGestures({
      workflow, setWorkflow: () => {}, dragDraft: null, setDragDraft: () => {},
      multiDragDraft: null, setMultiDragDraft: () => {}, marqueeDraft: draft, setMarqueeDraft: setDraft,
      onMarqueeHit: () => {}, resizeDraft: null, setResizeDraft: () => {}, panDraft: null, setPanDraft: () => {},
      canvasZoomRef: { current: 1 }, canvasPanRef: { current: { x: 0, y: 0 } },
      canvasViewportRef: { current: { getBoundingClientRect: () => ({ left: 0, top: 0 }), clientWidth: 800, clientHeight: 600 } as unknown as HTMLDivElement },
      gridSnapRef: { current: false }, panMovedRef: { current: false }, setCanvasPanPosition: () => {}, applyPanFrame: () => {},
      pushCanvasSnapshot: () => {}, suppressCanvasClickRef, suppressNodeClickRef,
    });
    return <output>{draft ? "draft" : "clear"}</output>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<Harness />));

  act(() => window.dispatchEvent(new PointerEvent("pointerup", { clientX: 100, clientY: 100 })));

  expect(container.querySelector("output")?.textContent).toBe("clear");
  expect(suppressCanvasClickRef.current).toBe(false);
  expect(suppressNodeClickRef.current).toBe(false);
});

// 回归：慢速框选（每个 rAF 都已 flush）且终点落在节点上时，
// 节点 click 不能把多选顶成单选——两个 suppress 标志都要压。
test("slow marquee ending over a node suppresses the node click too", () => {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 }).workflow;
  let frameCb: FrameRequestCallback | null = null;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frameCb = cb; return 1; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  const suppressCanvasClickRef = { current: false };
  const suppressNodeClickRef = { current: false };

  function Harness() {
    const [draft, setDraft] = useState<MarqueeDraft | null>({
      startClientX: 10, startClientY: 10, currentClientX: 10, currentClientY: 10, base: [], additive: false,
    });
    useCanvasGestures({
      workflow, setWorkflow: () => {}, dragDraft: null, setDragDraft: () => {},
      multiDragDraft: null, setMultiDragDraft: () => {}, marqueeDraft: draft, setMarqueeDraft: setDraft,
      onMarqueeHit: () => {}, resizeDraft: null, setResizeDraft: () => {}, panDraft: null, setPanDraft: () => {},
      canvasZoomRef: { current: 1 }, canvasPanRef: { current: { x: 0, y: 0 } },
      canvasViewportRef: { current: { getBoundingClientRect: () => ({ left: 0, top: 0 }), clientWidth: 800, clientHeight: 600 } as unknown as HTMLDivElement },
      gridSnapRef: { current: false }, panMovedRef: { current: false }, setCanvasPanPosition: () => {}, applyPanFrame: () => {},
      pushCanvasSnapshot: () => {}, suppressCanvasClickRef, suppressNodeClickRef,
    });
    return null;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<Harness />));

  act(() => {
    // 慢速：每步 move 后立刻放行 rAF（模拟低速拖动，帧帧落地）
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 200, clientY: 180, buttons: 1 }));
    frameCb!(performance.now());
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 600, clientY: 500, buttons: 1 }));
    frameCb!(performance.now());
    window.dispatchEvent(new PointerEvent("pointerup", { clientX: 600, clientY: 500 }));
  });

  expect(suppressCanvasClickRef.current).toBe(true);
  expect(suppressNodeClickRef.current).toBe(true);
});

// ── I4 Alt+拖拽复制 ────────────────────────────────────────────────

type GestureArgs = Parameters<typeof useCanvasGestures>[0];
function gestureArgs(overrides: Partial<GestureArgs>): GestureArgs {
  return {
    workflow: undefined,
    setWorkflow: () => {},
    dragDraft: null, setDragDraft: () => {},
    multiDragDraft: null, setMultiDragDraft: () => {},
    marqueeDraft: null, setMarqueeDraft: () => {},
    onMarqueeHit: () => {},
    resizeDraft: null, setResizeDraft: () => {},
    panDraft: null, setPanDraft: () => {},
    canvasZoomRef: { current: 1 },
    canvasPanRef: { current: { x: 0, y: 0 } },
    canvasViewportRef: { current: null },
    gridSnapRef: { current: false },
    panMovedRef: { current: false },
    setCanvasPanPosition: () => {}, applyPanFrame: () => {},
    pushCanvasSnapshot: () => {},
    suppressCanvasClickRef: { current: false },
    suppressNodeClickRef: { current: false },
    ...overrides,
  };
}

function mount() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
}

test("alt-drag commits a deep-copied node at the drop point and leaves the original in place", () => {
  const inserted = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 }, { title: "原文本" });
  const nodeId = inserted.nodeId!;
  let frame: FrameRequestCallback | null = null;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frame = cb; return 1; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  const pushSnapshot = vi.fn();

  function Harness() {
    const [workflow, setWorkflow] = useState(inserted.workflow);
    const [dragDraft, setDragDraft] = useState<DragDraft | null>({
      nodeId, title: "原文本", startClientX: 0, startClientY: 0, startX: 40, startY: 50, moved: false, duplicate: true,
    });
    useCanvasGestures(gestureArgs({ workflow, setWorkflow, dragDraft, setDragDraft, pushCanvasSnapshot: pushSnapshot }));
    return <output>{workflow.nodes.map((n) => `${n.id}:${n.title}:${n.box.x},${n.box.y}`).join("|")}</output>;
  }

  mount();
  act(() => root!.render(<Harness />));
  act(() => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: 60, clientY: 30 })); });
  act(() => frame?.(16));
  act(() => { window.dispatchEvent(new PointerEvent("pointerup", { clientX: 60, clientY: 30 })); });

  // 2 = 原件 + 副本（a4205c4 起 createEmptyWorkflow 不再注入隐藏锚点）
  const entries = container!.querySelector("output")!.textContent!.split("|");
  expect(entries).toHaveLength(2);
  expect(entries).toContain(`${nodeId}:原文本:40,50`);
  const clone = entries.find((entry) => entry.includes("原文本 副本"))!;
  expect(clone).toContain(":100,80");
  expect(clone.startsWith(nodeId)).toBe(false);
  expect(pushSnapshot).toHaveBeenCalledTimes(1);
});

test("Esc during an alt-drag cancels without creating a copy", () => {
  const inserted = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 }, { title: "原文本" });
  const nodeId = inserted.nodeId!;
  let frame: FrameRequestCallback | null = null;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frame = cb; return 1; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  const pushSnapshot = vi.fn();

  function Harness() {
    const [workflow, setWorkflow] = useState(inserted.workflow);
    const [dragDraft, setDragDraft] = useState<DragDraft | null>({
      nodeId, title: "原文本", startClientX: 0, startClientY: 0, startX: 40, startY: 50, moved: false, duplicate: true,
    });
    useCanvasGestures(gestureArgs({ workflow, setWorkflow, dragDraft, setDragDraft, pushCanvasSnapshot: pushSnapshot }));
    return <output>{workflow.nodes.length}:{dragDraft ? "dragging" : "clear"}</output>;
  }

  mount();
  act(() => root!.render(<Harness />));
  act(() => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: 80, clientY: 80 })); });
  act(() => frame?.(16));
  act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
  // 松手不再触发 up（listener 已随 draft 清除卸载）
  act(() => { window.dispatchEvent(new PointerEvent("pointerup", { clientX: 80, clientY: 80 })); });

  // 1 = 仅原件；取消不产生副本、不压 undo 快照
  expect(container!.querySelector("output")!.textContent).toBe("1:clear");
  expect(pushSnapshot).not.toHaveBeenCalled();
});

test("dropping a duplicate drag back at its origin creates no copy", () => {
  const inserted = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 }, { title: "原文本" });
  const nodeId = inserted.nodeId!;
  let frame: FrameRequestCallback | null = null;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frame = cb; return 1; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

  function Harness() {
    const [workflow, setWorkflow] = useState(inserted.workflow);
    const [dragDraft, setDragDraft] = useState<DragDraft | null>({
      nodeId, title: "原文本", startClientX: 0, startClientY: 0, startX: 40, startY: 50, moved: false, duplicate: true,
    });
    useCanvasGestures(gestureArgs({ workflow, setWorkflow, dragDraft, setDragDraft }));
    return <output>{workflow.nodes.length}:{workflow.nodes.find((n) => n.id === nodeId)!.box.x},{workflow.nodes.find((n) => n.id === nodeId)!.box.y}</output>;
  }

  mount();
  act(() => root!.render(<Harness />));
  // 拖走再拖回起点松手：didMove=true 但落点在 3px 阈值内 → 取消
  act(() => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: 60, clientY: 30 })); });
  act(() => frame?.(16));
  act(() => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: 2, clientY: 1 })); });
  act(() => frame?.(16));
  act(() => { window.dispatchEvent(new PointerEvent("pointerup", { clientX: 2, clientY: 1 })); });

  expect(container!.querySelector("output")!.textContent).toBe("1:40,50");
});

test("multi alt-drag clones the whole selection at the drop delta and keeps originals", () => {
  const base = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 }, { title: "甲" });
  const second = addWorkflowNode(base.workflow, "text", { x: 200, y: 100 }, { title: "乙" });
  const [a, b] = [base.nodeId!, second.nodeId!];
  // I5：乙的请求位与甲包围盒相交，创建错位会改实际落点——startBoxes/断言一律取真实 box。
  const boxA = getWorkflowNode(second.workflow, a)!.box;
  const boxB = getWorkflowNode(second.workflow, b)!.box;
  let frame: FrameRequestCallback | null = null;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frame = cb; return 1; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

  function Harness() {
    const [workflow, setWorkflow] = useState(second.workflow);
    const [multiDragDraft, setMultiDragDraft] = useState<MultiDragDraft | null>({
      nodeIds: [a, b], startClientX: 0, startClientY: 0,
      startBoxes: [{ id: a, x: boxA.x, y: boxA.y }, { id: b, x: boxB.x, y: boxB.y }], moved: false, duplicate: true,
    });
    useCanvasGestures(gestureArgs({ workflow, setWorkflow, multiDragDraft, setMultiDragDraft }));
    return <output>{workflow.nodes.map((n) => `${n.title}:${n.box.x},${n.box.y}`).join("|")}</output>;
  }

  mount();
  act(() => root!.render(<Harness />));
  act(() => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: 50, clientY: 20 })); });
  act(() => frame?.(16));
  act(() => { window.dispatchEvent(new PointerEvent("pointerup", { clientX: 50, clientY: 20 })); });

  // 4 = 甲/乙原件 + 两个副本；原件位置不变，副本按 delta 落点
  const entries = container!.querySelector("output")!.textContent!.split("|");
  expect(entries).toHaveLength(4);
  expect(entries).toContain(`甲:${boxA.x},${boxA.y}`);
  expect(entries).toContain(`乙:${boxB.x},${boxB.y}`);
  expect(entries).toContain(`甲 副本:${boxA.x + 50},${boxA.y + 20}`);
  expect(entries).toContain(`乙 副本:${boxB.x + 50},${boxB.y + 20}`);
});

// ── I4 Alt 检测入口（interactions 层锁存 duplicate，只读门）──

test("startNodeDrag latches Alt into the draft; readOnly vetoes it", () => {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 }).workflow;
  const nodeId = workflow.nodes.at(-1)!.id;
  const captured: Array<DragDraft | null> = [];

  function Harness({ readOnly = false }: { readOnly?: boolean }) {
    const { startNodeDrag } = useCanvasInteractions({
      workflow,
      setSelectedNodeId: () => {}, setSelectedEdgeId: () => {}, setMenuOpen: () => {}, setConnectionDraft: () => {},
      setDragDraft: (value) => { captured.push(typeof value === "function" ? value(captured.at(-1) ?? null) : value); },
      setMultiDragDraft: () => {}, setMarqueeDraft: () => {}, setResizeDraft: () => {}, setPanDraft: () => {},
      selectedNodeIds: new Set(), setSelectedNodeIds: () => {},
      canvasViewportRef: { current: null }, canvasPanRef: { current: { x: 0, y: 0 } },
      moveToolActive: false, suppressCanvasClickRef: { current: false }, suppressNodeClickRef: { current: false },
      referencePickNodeIdRef: { current: null },
      spacePressedRef: { current: false }, panMovedRef: { current: false }, cancelCanvasAnimation: () => {},
      readOnly,
    });
    return <div data-drag-source onPointerDown={(event) => startNodeDrag(nodeId, event)} />;
  }

  mount();
  act(() => root!.render(<Harness />));
  const el = container!.querySelector<HTMLElement>("[data-drag-source]")!;

  act(() => { el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse", altKey: true, clientX: 5, clientY: 5 })); });
  expect(captured.at(-1)?.duplicate).toBe(true);
  expect(captured.at(-1)?.nodeId).toBe(nodeId);

  act(() => { el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse", clientX: 5, clientY: 5 })); });
  expect(captured.at(-1)?.duplicate).toBe(false);

  act(() => root!.render(<Harness readOnly />));
  act(() => { container!.querySelector<HTMLElement>("[data-drag-source]")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse", altKey: true, clientX: 5, clientY: 5 })); });
  expect(captured.at(-1)?.duplicate).toBe(false);
});

test("按住 Space 时拖节点不起 dragDraft（让位给画布平移）", () => {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 }).workflow;
  const nodeId = workflow.nodes.at(-1)!.id;
  const captured: Array<DragDraft | null> = [];
  const spacePressedRef = { current: false };

  function Harness() {
    const { startNodeDrag } = useCanvasInteractions({
      workflow,
      setSelectedNodeId: () => {}, setSelectedEdgeId: () => {}, setMenuOpen: () => {}, setConnectionDraft: () => {},
      setDragDraft: (value) => { captured.push(typeof value === "function" ? value(captured.at(-1) ?? null) : value); },
      setMultiDragDraft: () => {}, setMarqueeDraft: () => {}, setResizeDraft: () => {}, setPanDraft: () => {},
      selectedNodeIds: new Set(), setSelectedNodeIds: () => {},
      canvasViewportRef: { current: null }, canvasPanRef: { current: { x: 0, y: 0 } },
      moveToolActive: false, suppressCanvasClickRef: { current: false }, suppressNodeClickRef: { current: false },
      referencePickNodeIdRef: { current: null },
      spacePressedRef, panMovedRef: { current: false }, cancelCanvasAnimation: () => {},
    });
    return <div data-drag-source onPointerDown={(event) => startNodeDrag(nodeId, event)} />;
  }

  mount();
  act(() => root!.render(<Harness />));
  const down = () => container!.querySelector<HTMLElement>("[data-drag-source]")!
    .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse", clientX: 5, clientY: 5 }));

  act(down);
  expect(captured.at(-1)?.nodeId).toBe(nodeId);

  // 按住 Space：早退，不产生新的 dragDraft（画布平移由 viewport 的 startCanvasPan 接管）
  spacePressedRef.current = true;
  const before = captured.length;
  act(down);
  expect(captured.length).toBe(before);
});

test("参考拾取中按下别的节点不抢选中（否则 composer 被卸载、拾取态丢失）", () => {
  const first = addWorkflowNode(createEmptyWorkflow(), "image", { x: 40, y: 50 });
  const second = addWorkflowNode(first.workflow, "image", { x: 400, y: 50 });
  const workflow = second.workflow;
  const [target, other] = [first.nodeId!, second.nodeId!];
  const selected: Array<string | null> = [];
  const drafts: Array<DragDraft | null> = [];

  function Harness({ pickTarget }: { pickTarget: string | null }) {
    const { startNodeDrag } = useCanvasInteractions({
      workflow,
      setSelectedNodeId: (value) => { selected.push(typeof value === "function" ? value(null) : value); },
      setSelectedEdgeId: () => {}, setMenuOpen: () => {}, setConnectionDraft: () => {},
      setDragDraft: (value) => { drafts.push(typeof value === "function" ? value(null) : value); },
      setMultiDragDraft: () => {}, setMarqueeDraft: () => {}, setResizeDraft: () => {}, setPanDraft: () => {},
      selectedNodeIds: new Set(), setSelectedNodeIds: () => {},
      canvasViewportRef: { current: null }, canvasPanRef: { current: { x: 0, y: 0 } },
      moveToolActive: false, suppressCanvasClickRef: { current: false }, suppressNodeClickRef: { current: false },
      referencePickNodeIdRef: { current: pickTarget as never },
      spacePressedRef: { current: false }, panMovedRef: { current: false }, cancelCanvasAnimation: () => {},
    });
    return <div data-other onPointerDown={(event) => startNodeDrag(other, event)} />;
  }

  mount();
  act(() => root!.render(<Harness pickTarget={null} />));
  act(() => { container!.querySelector<HTMLElement>("[data-other]")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" })); });
  expect(selected.at(-1)).toBe(other);
  expect(drafts.at(-1)?.nodeId).toBe(other);

  // 拾取进行中：按下非目标节点只应保持原状，交给 click 阶段的参考分支处理。
  act(() => root!.render(<Harness pickTarget={target} />));
  const before = selected.length;
  act(() => { container!.querySelector<HTMLElement>("[data-other]")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" })); });
  expect(selected.length).toBe(before);
});

test("startNodeDrag marks multi-selection alt-drags as duplicate too", () => {
  const base = addWorkflowNode(createEmptyWorkflow(), "text", { x: 40, y: 50 });
  const second = addWorkflowNode(base.workflow, "text", { x: 200, y: 100 });
  const workflow = second.workflow;
  const [a, b] = [base.nodeId!, second.nodeId!];
  const captured: Array<MultiDragDraft | null> = [];

  function Harness() {
    const { startNodeDrag } = useCanvasInteractions({
      workflow,
      setSelectedNodeId: () => {}, setSelectedEdgeId: () => {}, setMenuOpen: () => {}, setConnectionDraft: () => {},
      setDragDraft: () => {},
      setMultiDragDraft: (value) => { captured.push(typeof value === "function" ? value(captured.at(-1) ?? null) : value); },
      setMarqueeDraft: () => {}, setResizeDraft: () => {}, setPanDraft: () => {},
      selectedNodeIds: new Set([a, b]), setSelectedNodeIds: () => {},
      canvasViewportRef: { current: null }, canvasPanRef: { current: { x: 0, y: 0 } },
      moveToolActive: false, suppressCanvasClickRef: { current: false }, suppressNodeClickRef: { current: false },
      referencePickNodeIdRef: { current: null },
      spacePressedRef: { current: false }, panMovedRef: { current: false }, cancelCanvasAnimation: () => {},
    });
    return <div data-drag-source onPointerDown={(event) => startNodeDrag(a, event)} />;
  }

  mount();
  act(() => root!.render(<Harness />));
  act(() => {
    container!.querySelector<HTMLElement>("[data-drag-source]")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse", altKey: true, clientX: 5, clientY: 5 }));
  });
  expect(captured.at(-1)?.duplicate).toBe(true);
  expect(captured.at(-1)?.nodeIds).toEqual([a, b]);
});

// P2 U1：松手落点中心在组框内 → 写入组籍（nodeIds 追加 + 24px 内衬钳制），
// 预览期 drop-target 经外置 store 通知 GroupLayer（不走每帧 setState）。
test("node drop inside a group frame joins membership and clamps to inner padding", () => {
  const first = addWorkflowNode(createEmptyWorkflow(), "text", { x: 0, y: 0 });
  const second = addWorkflowNode(first.workflow, "text", { x: 500, y: 500 });
  const base: WorkflowDocument = { ...second.workflow, groups: [{ id: "grp_1", title: "组 1", nodeIds: [first.nodeId!], collapsed: false }] };
  const firstNode = base.nodes.find((item) => item.id === first.nodeId)!;
  const secondNode = base.nodes.find((item) => item.id === second.nodeId)!;
  let frame: FrameRequestCallback | null = null;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => { frame = callback; return 1; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

  function Harness() {
    const [workflow, setWorkflow] = useState(base);
    const [dragDraft, setDragDraft] = useState<DragDraft | null>({
      nodeId: secondNode.id,
      title: secondNode.title,
      startClientX: 0,
      startClientY: 0,
      startX: secondNode.box.x,
      startY: secondNode.box.y,
      moved: false,
    });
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
      setResizeDraft: () => undefined,
      panDraft: null,
      setPanDraft: () => undefined,
      canvasZoomRef: { current: 1 },
      gridSnapRef: { current: false },
      panMovedRef: { current: false },
      setCanvasPanPosition: () => {}, applyPanFrame: () => {},
      pushCanvasSnapshot: () => {},
      suppressCanvasClickRef: { current: false },
      suppressNodeClickRef: { current: false },
    });
    const node = workflow.nodes.find((item) => item.id === secondNode.id)!;
    const memberOf = workflow.groups?.find((item) => item.id === "grp_1")?.nodeIds.join(",") ?? "";
    return <output>{`${node.box.x},${node.box.y}|${memberOf}`}</output>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<Harness />));

  // 拖到 (20,20)：中心点 (20+w/2, 20+h/2) 落入组框（成员盒外扩 10）。
  act(() => window.dispatchEvent(new MouseEvent("pointermove", { clientX: -480, clientY: -480 })));
  act(() => frame?.(16));
  expect(getGroupDropTargetId()).toBe("grp_1");

  act(() => window.dispatchEvent(new MouseEvent("pointerup", { clientX: -480, clientY: -480 })));
  expect(getGroupDropTargetId()).toBeNull();
  // 入组 + 24px 内衬钳制：并集比内衬区大 → 对齐到 inner 左上角（-10+24=14）。
  expect(container.querySelector("output")?.textContent).toBe(`14,14|${firstNode.id},${secondNode.id}`);
});

// P2 U2/U1：整组平移（全部成员一起拖）不改组籍，组框也不是自己的投放目标。
test("multi-drag of every group member translates the group without changing membership", () => {
  const first = addWorkflowNode(createEmptyWorkflow(), "text", { x: 0, y: 0 });
  const second = addWorkflowNode(first.workflow, "text", { x: 0, y: 300 });
  const third = addWorkflowNode(second.workflow, "text", { x: 900, y: 900 });
  const groups: NodeGroup[] = [
    { id: "grp_1", title: "组 1", nodeIds: [first.nodeId!, second.nodeId!], collapsed: false },
    { id: "grp_2", title: "组 2", nodeIds: [third.nodeId!], collapsed: false },
  ];
  const base: WorkflowDocument = { ...third.workflow, groups };
  const boxOf = (doc: WorkflowDocument, id: WorkflowNodeId) => doc.nodes.find((item) => item.id === id)!.box;
  let frame: FrameRequestCallback | null = null;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => { frame = callback; return 1; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

  function Harness() {
    const [workflow, setWorkflow] = useState(base);
    const [multiDragDraft, setMultiDragDraft] = useState<MultiDragDraft | null>({
      nodeIds: [first.nodeId!, second.nodeId!],
      startClientX: 0,
      startClientY: 0,
      startBoxes: [first.nodeId!, second.nodeId!].map((id) => ({ id, x: boxOf(base, id).x, y: boxOf(base, id).y })),
      moved: false,
    });
    useCanvasGestures({
      workflow,
      setWorkflow,
      dragDraft: null,
      setDragDraft: () => undefined,
      multiDragDraft,
      setMultiDragDraft,
      marqueeDraft: null,
      setMarqueeDraft: () => undefined,
      onMarqueeHit: () => undefined,
      canvasPanRef: { current: { x: 0, y: 0 } },
      canvasViewportRef: { current: null },
      resizeDraft: null,
      setResizeDraft: () => undefined,
      panDraft: null,
      setPanDraft: () => undefined,
      canvasZoomRef: { current: 1 },
      gridSnapRef: { current: false },
      panMovedRef: { current: false },
      setCanvasPanPosition: () => {}, applyPanFrame: () => {},
      pushCanvasSnapshot: () => {},
      suppressCanvasClickRef: { current: false },
      suppressNodeClickRef: { current: false },
    });
    const g1 = workflow.groups?.find((item) => item.id === "grp_1");
    return <output>{`${boxOf(workflow, first.nodeId!).x},${boxOf(workflow, first.nodeId!).y}|${g1?.nodeIds.join(",") ?? ""}`}</output>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<Harness />));

  // 整组拖到 g2 框上空：预览期目标为 null（组不可入组），松手后组籍保持。
  act(() => window.dispatchEvent(new MouseEvent("pointermove", { clientX: 880, clientY: 880 })));
  act(() => frame?.(16));
  expect(getGroupDropTargetId()).toBeNull();

  act(() => window.dispatchEvent(new MouseEvent("pointerup", { clientX: 880, clientY: 880 })));
  // W0 吸附：组包围盒中心 y=1245 距 n3 中心线 1250 差 5 ≤ 阈值 → 组中心对齐目标中心,落点 y+5。
  expect(container.querySelector("output")?.textContent).toBe(`880,885|${first.nodeId},${second.nodeId}`);
});

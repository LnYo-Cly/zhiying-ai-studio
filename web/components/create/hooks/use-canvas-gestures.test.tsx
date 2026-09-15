/** @vitest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type NodeGroup, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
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
      setCanvasPanPosition: () => {}, applyPanFrame: () => {},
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
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 220, clientY: 260, buttons: 1 }));
  });
  expect(frame).not.toBeNull();
  act(() => frame!(performance.now()));

  expect(onMarqueeHit).toHaveBeenCalled();
  const hitArg = onMarqueeHit.mock.calls[0][0] as string[];
  expect(hitArg.length).toBeGreaterThanOrEqual(0);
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
      setBanner: () => {},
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
      pushCanvasSnapshot: () => {}, suppressCanvasClickRef: { current: false }, suppressNodeClickRef: { current: false }, setBanner: () => {},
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
      setBanner: () => {},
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
      pushCanvasSnapshot: () => {}, suppressCanvasClickRef, suppressNodeClickRef, setBanner: () => {},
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
      pushCanvasSnapshot: () => {}, suppressCanvasClickRef, suppressNodeClickRef, setBanner: () => {},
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
      setBanner: () => {},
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
      setBanner: () => {},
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
  expect(container.querySelector("output")?.textContent).toBe(`880,880|${first.nodeId},${second.nodeId}`);
});

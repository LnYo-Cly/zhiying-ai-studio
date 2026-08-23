"use client";

import { useEffect, type Dispatch, type SetStateAction } from "react";
import type { WorkflowDocument, WorkflowNode, WorkflowNodeId, WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { CANVAS_GRID_SIZE, TEXT_NODE_MIN_HEIGHT, TEXT_NODE_MIN_WIDTH, type DragDraft, type MarqueeDraft, type MultiDragDraft, type PanDraft, type ResizeDraft } from "../canvas/canvas-types";
import { marqueeHitNodes } from "../canvas/canvas-utils";
import { buildCurve, getPortPoint, moveWorkflowNode, resizeWorkflowNode } from "../canvas/canvas-utils";

function findNodeCard(nodeId: WorkflowNodeId) {
  return Array.from(document.querySelectorAll<HTMLElement>("[data-node-card]")).find((element) => element.dataset.nodeId === nodeId);
}

function updateDragDom(workflow: WorkflowDocument | undefined, nodeId: WorkflowNodeId, position: WorkflowPoint) {
  const card = findNodeCard(nodeId);
  if (card) card.style.transform = `translate3d(${position.x}px, ${position.y}px, 0)`;
  if (!workflow) return;
  const movedNode = workflow.nodes.find((node) => node.id === nodeId);
  if (!movedNode) return;
  const previewNode: WorkflowNode = { ...movedNode, box: { ...movedNode.box, x: position.x, y: position.y } };
  workflow.edges.forEach((edge) => {
    if (edge.source.nodeId !== nodeId && edge.target.nodeId !== nodeId) return;
    const source = edge.source.nodeId === nodeId ? previewNode : workflow.nodes.find((node) => node.id === edge.source.nodeId);
    const target = edge.target.nodeId === nodeId ? previewNode : workflow.nodes.find((node) => node.id === edge.target.nodeId);
    if (!source || !target) return;
    const path = buildCurve(getPortPoint(source, "output"), getPortPoint(target, "input"));
    document.querySelectorAll<SVGPathElement>("[data-workflow-edge-path]").forEach((element) => {
      if (element.getAttribute("data-workflow-edge-path") === edge.id) element.setAttribute("d", path);
    });
  });
}

export function useCanvasGestures({ workflow, setWorkflow, dragDraft, setDragDraft, multiDragDraft, setMultiDragDraft, marqueeDraft, setMarqueeDraft, onMarqueeHit, resizeDraft, setResizeDraft, panDraft, setPanDraft, canvasZoomRef, canvasPanRef, canvasViewportRef, gridSnapRef, panMovedRef, setCanvasPanPosition, applyPanFrame, pushCanvasSnapshot, suppressCanvasClickRef, suppressNodeClickRef, setBanner }: { workflow?: WorkflowDocument; setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>; dragDraft: DragDraft | null; setDragDraft: Dispatch<SetStateAction<DragDraft | null>>; multiDragDraft: MultiDragDraft | null; setMultiDragDraft: Dispatch<SetStateAction<MultiDragDraft | null>>; marqueeDraft: MarqueeDraft | null; setMarqueeDraft: Dispatch<SetStateAction<MarqueeDraft | null>>; onMarqueeHit: (hit: string[], additive: boolean, base: string[]) => void; resizeDraft: ResizeDraft | null; setResizeDraft: Dispatch<SetStateAction<ResizeDraft | null>>; panDraft: PanDraft | null; setPanDraft: Dispatch<SetStateAction<PanDraft | null>>; canvasZoomRef: { current: number }; canvasPanRef: { current: { x: number; y: number } }; canvasViewportRef: { current: HTMLDivElement | null }; gridSnapRef: { current: boolean }; panMovedRef: { current: boolean }; setCanvasPanPosition: (next: { x: number; y: number }) => void; applyPanFrame: (next: { x: number; y: number }) => void; pushCanvasSnapshot: () => void; suppressCanvasClickRef: { current: boolean }; suppressNodeClickRef: { current: boolean }; setBanner: (value: string) => void }) {
  useEffect(() => {
    if (!dragDraft) return;
    const draft = dragDraft;
    let didMove = draft.moved;
    let frame = 0;
    let pending: { x: number; y: number } | null = null;
    let latestPosition = { x: draft.startX, y: draft.startY };
    function flush() {
      frame = 0;
      if (!pending) return;
      const position = pending;
      pending = null;
      latestPosition = position;
      updateDragDom(workflow, draft.nodeId, position);
    }
    function move(event: PointerEvent) {
      const zoom = canvasZoomRef.current || 1;
      const dx = (event.clientX - draft.startClientX) / zoom;
      const dy = (event.clientY - draft.startClientY) / zoom;
      if (!didMove && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
        didMove = true;
        pushCanvasSnapshot();
      }
      const step = gridSnapRef.current ? CANVAS_GRID_SIZE : 1;
      pending = { x: Math.round((draft.startX + dx) / step) * step, y: Math.round((draft.startY + dy) / step) * step };
      if (!frame) frame = window.requestAnimationFrame(flush);
    }
    function up() {
      if (frame) window.cancelAnimationFrame(frame);
      flush();
      if (didMove) {
        setWorkflow((current) => moveWorkflowNode(current, draft.nodeId, latestPosition));
        suppressCanvasClickRef.current = true;
        suppressNodeClickRef.current = true;
        window.setTimeout(() => { suppressCanvasClickRef.current = false; suppressNodeClickRef.current = false; }, 0);
        setBanner(`已移动 ${draft.title}。`);
      }
      setDragDraft(null);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [dragDraft, setWorkflow, workflow]);

  useEffect(() => {
    if (!resizeDraft) return;
    const draft = resizeDraft;
    let didMove = draft.moved;
    let frame = 0;
    let pending: { width: number; height: number } | null = null;
    let latestSize = { width: draft.startWidth, height: draft.startHeight };
    function flush() {
      frame = 0;
      if (!pending) return;
      latestSize = pending;
      pending = null;
      // DOM 直写：拖动期间只写卡宽高（外层定位 div + 内层 article 同步），
      // up 时一次性 setWorkflow 提交。
      const card = findNodeCard(draft.nodeId);
      if (card) {
        card.style.width = `${latestSize.width}px`;
        card.style.height = `${latestSize.height}px`;
        const body = card.querySelector<HTMLElement>("article");
        if (body) { body.style.width = `${latestSize.width}px`; body.style.height = `${latestSize.height}px`; }
      }
    }
    function move(event: PointerEvent) {
      const zoom = canvasZoomRef.current || 1;
      const width = Math.max(TEXT_NODE_MIN_WIDTH, draft.startWidth + (event.clientX - draft.startClientX) / zoom);
      const height = Math.max(TEXT_NODE_MIN_HEIGHT, draft.startHeight + (event.clientY - draft.startClientY) / zoom);
      if (!didMove && (Math.abs(width - draft.startWidth) > 2 || Math.abs(height - draft.startHeight) > 2)) {
        didMove = true;
        pushCanvasSnapshot();
      }
      pending = { width, height };
      if (!frame) frame = window.requestAnimationFrame(flush);
    }
    function up() {
      if (frame) { window.cancelAnimationFrame(frame); frame = 0; }
      flush();
      if (didMove) {
        const size = latestSize;
        setWorkflow((current) => resizeWorkflowNode(current, draft.nodeId, size));
        suppressCanvasClickRef.current = true;
        suppressNodeClickRef.current = true;
        window.setTimeout(() => { suppressCanvasClickRef.current = false; suppressNodeClickRef.current = false; }, 0);
        setBanner(`已调整 ${draft.title} 尺寸。`);
      }
      setResizeDraft(null);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [resizeDraft]);

  useEffect(() => {
    if (!panDraft) return;
    const draft = panDraft; let frame = 0; let pending: { x: number; y: number } | null = null;
    function flush() { frame = 0; if (pending) { applyPanFrame(pending); pending = null; } }
    function move(event: PointerEvent) { const dx = event.clientX - draft.startClientX; const dy = event.clientY - draft.startClientY; const moved = draft.moved || Math.abs(dx) > 3 || Math.abs(dy) > 3; panMovedRef.current ||= moved; pending = { x: draft.startPanX + dx, y: draft.startPanY + dy }; if (!frame) frame = window.requestAnimationFrame(flush); if (moved !== draft.moved) setPanDraft((current) => current ? { ...current, moved } : current); }
    function up() { if (frame) window.cancelAnimationFrame(frame); if (pending) { applyPanFrame(pending); pending = null; } setCanvasPanPosition(canvasPanRef.current); if (panMovedRef.current) { suppressCanvasClickRef.current = true; window.setTimeout(() => { suppressCanvasClickRef.current = false; }, 0); setBanner("已平移画布。"); } setPanDraft(null); }
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up, { once: true }); return () => { if (frame) window.cancelAnimationFrame(frame); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [panDraft]);

  // 多选拖动：整组按 delta 平移（snap 作用于组），rAF 内 setWorkflow（resize-draft 同款节流）
  useEffect(() => {
    if (!multiDragDraft) return;
    const draft = multiDragDraft;
    let didMove = draft.moved;
    let frame = 0;
    let pending: { x: number; y: number } | null = null;
    let latestDelta = { x: 0, y: 0 };
    function flush() {
      frame = 0;
      if (!pending) return;
      latestDelta = pending;
      pending = null;
      // DOM 直写（与单节点 updateDragDom 同族）：拖动期间只写 transform，
      // up 时一次性 setWorkflow 提交——多选拖拽不再每帧整树重渲。
      for (const box of draft.startBoxes) {
        const card = findNodeCard(box.id);
        if (card) card.style.transform = `translate3d(${box.x + latestDelta.x}px, ${box.y + latestDelta.y}px, 0)`;
      }
    }
    function move(event: PointerEvent) {
      const zoom = canvasZoomRef.current || 1;
      const dx = (event.clientX - draft.startClientX) / zoom;
      const dy = (event.clientY - draft.startClientY) / zoom;
      if (!didMove && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
        didMove = true;
        pushCanvasSnapshot();
      }
      const step = gridSnapRef.current ? CANVAS_GRID_SIZE : 1;
      pending = { x: Math.round(dx / step) * step, y: Math.round(dy / step) * step };
      if (!frame) frame = window.requestAnimationFrame(flush);
    }
    function up() {
      if (frame) { window.cancelAnimationFrame(frame); frame = 0; }
      flush();
      if (didMove) {
        const delta = latestDelta;
        setWorkflow((current) => ({
          ...current,
          updatedAt: new Date().toISOString(),
          nodes: current.nodes.map((node) => {
            const box = draft.startBoxes.find((item) => item.id === node.id);
            return box ? { ...node, box: { ...node.box, x: box.x + delta.x, y: box.y + delta.y } } : node;
          }),
        }));
        suppressCanvasClickRef.current = true;
        suppressNodeClickRef.current = true;
        window.setTimeout(() => { suppressCanvasClickRef.current = false; suppressNodeClickRef.current = false; }, 0);
        setBanner(`已移动 ${draft.nodeIds.length} 个节点。`);
      }
      setMultiDragDraft(null);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [multiDragDraft, setWorkflow, pushCanvasSnapshot]);

  // 框选：选框几何 + 实时命中（rAF 节流），松手保留结果并抑制误清空
  useEffect(() => {
    if (!marqueeDraft) return;
    const draft = marqueeDraft;
    let frame = 0;
    let pending = { x: draft.currentClientX, y: draft.currentClientY };
    let moved = false;
    function hitAt(x: number, y: number) {
      const viewport = canvasViewportRef.current;
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      const zoom = canvasZoomRef.current || 1;
      const pan = canvasPanRef.current;
      const worldRect = {
        x: (Math.min(draft.startClientX, x) - rect.left - pan.x) / zoom,
        y: (Math.min(draft.startClientY, y) - rect.top - pan.y) / zoom,
        width: Math.abs(x - draft.startClientX) / zoom,
        height: Math.abs(y - draft.startClientY) / zoom,
      };
      onMarqueeHit(marqueeHitNodes(workflow?.nodes ?? [], worldRect), draft.additive, draft.base);
    }
    function flush() {
      frame = 0;
      setMarqueeDraft((current) => current ? { ...current, currentClientX: pending.x, currentClientY: pending.y } : current);
      hitAt(pending.x, pending.y);
    }
    function move(event: PointerEvent) {
      if (!moved && (Math.abs(event.clientX - draft.startClientX) > 3 || Math.abs(event.clientY - draft.startClientY) > 3)) moved = true;
      pending = { x: event.clientX, y: event.clientY };
      if (!frame) frame = window.requestAnimationFrame(flush);
    }
    function up() {
      // 命中只在 rAF 回调里算；直接 cancel 会丢掉最后一次（也是最终矩形的）命中，
      // 表现为快速拖选“有时选不上”。先按最终坐标补算一次，再取消挂起帧。
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
        hitAt(pending.x, pending.y);
      }
      if (moved) {
        // 事件顺序是 pointerup → click，setTimeout(0) 会在 click 之前清掉标志，
        // 于是背景 click 把刚框好的选区当空白点击清空。交给 click 自己消费一次。
        suppressCanvasClickRef.current = true;
        // 慢速仔细框选的终点常落在节点上：节点 click 走 selectNode 会把多选顶成单选，
        // 表现为「框得慢不生效、框得快（终点在空白）正常」。两个标志一起压。
        suppressNodeClickRef.current = true;
        // 兜底：若这次松手后没有 click 到达，标志不能长期留 true，
        // 否则下一次真正的点击会被它吃掉。
        window.setTimeout(() => { suppressCanvasClickRef.current = false; suppressNodeClickRef.current = false; }, 400);
        setBanner("框选完成。");
      }
      setMarqueeDraft(null);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [marqueeDraft, workflow, onMarqueeHit]);
}

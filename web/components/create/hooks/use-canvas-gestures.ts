"use client";

import { useEffect, type Dispatch, type SetStateAction } from "react";
import type { WorkflowDocument, WorkflowNode, WorkflowNodeId, WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { CANVAS_GRID_SIZE, TEXT_NODE_MIN_HEIGHT, TEXT_NODE_MIN_WIDTH, type DragDraft, type PanDraft, type ResizeDraft } from "../canvas/canvas-types";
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

export function useCanvasGestures({ workflow, setWorkflow, dragDraft, setDragDraft, resizeDraft, setResizeDraft, panDraft, setPanDraft, canvasZoomRef, gridSnapRef, panMovedRef, setCanvasPanPosition, pushCanvasSnapshot, suppressCanvasClickRef, suppressNodeClickRef, setBanner }: { workflow?: WorkflowDocument; setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>; dragDraft: DragDraft | null; setDragDraft: Dispatch<SetStateAction<DragDraft | null>>; resizeDraft: ResizeDraft | null; setResizeDraft: Dispatch<SetStateAction<ResizeDraft | null>>; panDraft: PanDraft | null; setPanDraft: Dispatch<SetStateAction<PanDraft | null>>; canvasZoomRef: { current: number }; gridSnapRef: { current: boolean }; panMovedRef: { current: boolean }; setCanvasPanPosition: (next: { x: number; y: number }) => void; pushCanvasSnapshot: () => void; suppressCanvasClickRef: { current: boolean }; suppressNodeClickRef: { current: boolean }; setBanner: (value: string) => void }) {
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
    function flush() {
      frame = 0;
      if (!pending) return;
      const size = pending;
      pending = null;
      setWorkflow((current) => resizeWorkflowNode(current, draft.nodeId, size));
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
      if (frame) window.cancelAnimationFrame(frame);
      flush();
      if (didMove) {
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
    function flush() { frame = 0; if (pending) { setCanvasPanPosition(pending); pending = null; } }
    function move(event: PointerEvent) { const dx = event.clientX - draft.startClientX; const dy = event.clientY - draft.startClientY; const moved = draft.moved || Math.abs(dx) > 3 || Math.abs(dy) > 3; panMovedRef.current ||= moved; pending = { x: draft.startPanX + dx, y: draft.startPanY + dy }; if (!frame) frame = window.requestAnimationFrame(flush); if (moved !== draft.moved) setPanDraft((current) => current ? { ...current, moved } : current); }
    function up() { if (frame) window.cancelAnimationFrame(frame); flush(); if (panMovedRef.current) { suppressCanvasClickRef.current = true; window.setTimeout(() => { suppressCanvasClickRef.current = false; }, 0); setBanner("已平移画布。"); } setPanDraft(null); }
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up, { once: true }); return () => { if (frame) window.cancelAnimationFrame(frame); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [panDraft]);
}

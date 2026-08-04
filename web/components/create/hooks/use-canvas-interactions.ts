import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { isBlankCanvasEvent, isInteractiveElement, isRenderableNode } from "../canvas/canvas-utils";
import type { DragDraft, PanDraft, ResizeDraft } from "../canvas/canvas-types";

type Args = {
  workflow: WorkflowDocument;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setSelectedEdgeId: (value: null) => void;
  setMenuOpen: (value: boolean) => void;
  setConnectionDraft: (value: null) => void;
  setDragDraft: Dispatch<SetStateAction<DragDraft | null>>;
  setResizeDraft: Dispatch<SetStateAction<ResizeDraft | null>>;
  setPanDraft: Dispatch<SetStateAction<PanDraft | null>>;
  canvasViewportRef: MutableRefObject<HTMLDivElement | null>;
  canvasPanRef: MutableRefObject<{ x: number; y: number }>;
  spacePressedRef: MutableRefObject<boolean>;
  panMovedRef: MutableRefObject<boolean>;
  cancelCanvasAnimation: () => void;
};

export function useCanvasInteractions({
  workflow, setSelectedNodeId, setSelectedEdgeId, setMenuOpen, setConnectionDraft,
  setDragDraft, setResizeDraft, setPanDraft, canvasViewportRef,
  canvasPanRef, spacePressedRef, panMovedRef, cancelCanvasAnimation,
}: Args) {
  function startNodeDrag(nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLElement>) {
    if (event.button !== 0 || isInteractiveElement(event.target)) return;
    const node = workflow.nodes.find((item) => item.id === nodeId);
    if (!node || !isRenderableNode(node)) return;
    setSelectedNodeId(nodeId); setSelectedEdgeId(null); setMenuOpen(false); setConnectionDraft(null);
    setDragDraft({ nodeId, title: node.title, startClientX: event.clientX, startClientY: event.clientY, startX: node.box.x, startY: node.box.y, moved: false });
  }

  function startNodeResize(nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    const node = workflow.nodes.find((item) => item.id === nodeId);
    if (!node || node.kind !== "text") return;
    event.preventDefault(); event.stopPropagation();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* noop */ }
    setSelectedNodeId(nodeId); setSelectedEdgeId(null); setConnectionDraft(null);
    setResizeDraft({ nodeId, title: node.title, startClientX: event.clientX, startClientY: event.clientY, startWidth: node.box.width, startHeight: node.box.height, moved: false });
  }

  function startCanvasPan(event: React.PointerEvent<HTMLElement>) {
    if (!isBlankCanvasEvent(event)) return;
    const isMouseMiddlePan = event.pointerType === "mouse" && event.button === 1;
    const isMouseSpacePan = event.pointerType === "mouse" && event.button === 0 && spacePressedRef.current;
    const isTouchOrPenPan = event.pointerType !== "mouse" && event.button === 0;
    if (!isMouseMiddlePan && !isMouseSpacePan && !isTouchOrPenPan || !canvasViewportRef.current) return;
    cancelCanvasAnimation(); event.preventDefault(); panMovedRef.current = false;
    setPanDraft({ startClientX: event.clientX, startClientY: event.clientY, startPanX: canvasPanRef.current.x, startPanY: canvasPanRef.current.y, moved: false });
  }

  return { startNodeDrag, startNodeResize, startCanvasPan };
}

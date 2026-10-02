"use client";

import { useEffect, type Dispatch, type SetStateAction } from "react";
import {
  applyGroupDrop,
  buildEdgeIndex,
  buildNodeIndex,
  findDropTargetGroupId,
  type GroupDropMove,
  type WorkflowDocument,
} from "@/lib/zhiying/workflow-model";
import { CANVAS_GRID_SIZE, type MultiDragDraft } from "../canvas/canvas-types";
import { clearComposerAnchorOffsets, clearGroupFrameOffsets, findNodeCard, writeComposerAnchorOffset, writeGroupFrameOffsets } from "../canvas/canvas-utils";
import { EMPTY_SNAP_LINES, buildSnapLines, clearSnapGuides, resolveBoxSnap, snapThreshold, writeSnapGuides, type SnapGuides } from "@/lib/zhiying/canvas-snap";
import { markCanvasInteracting, worldViewportRect } from "../canvas/canvas-viewport-utils";
import { setGroupDropTargetId } from "../canvas/group-drop-target";
import { duplicateWorkflowNodes } from "../canvas/duplicate-workflow-nodes";
import { indexEdgePaths, writeAdjacentEdgePaths } from "./use-canvas-gestures";

type NodeIndex = ReturnType<typeof buildNodeIndex>;

/** 多选拖动：整组按 delta 平移（snap 作用于组），rAF 内 DOM 直写，up 时一次
 *  setWorkflow 提交；Alt 拖拽复制（I4）与组归属重算/组框随动/drop-target（I2/I3）
 *  在此收口——与单拖共用同一套提交语义。 */
export function useCanvasMultiDrag({ workflow, setWorkflow, multiDragDraft, setMultiDragDraft, canvasZoomRef, canvasPanRef, canvasViewportRef, gridSnapRef, pushCanvasSnapshot, suppressPostDragClicks }: {
  workflow?: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  multiDragDraft: MultiDragDraft | null;
  setMultiDragDraft: Dispatch<SetStateAction<MultiDragDraft | null>>;
  canvasZoomRef: { current: number };
  canvasPanRef: { current: { x: number; y: number } };
  canvasViewportRef: { current: HTMLDivElement | null };
  gridSnapRef: { current: boolean };
  pushCanvasSnapshot: () => void;
  suppressPostDragClicks: () => void;
}) {
  useEffect(() => {
    if (!multiDragDraft) return;
    const draft = multiDragDraft;
    const groups = workflow?.groups ?? [];
    const nodeIndex: NodeIndex = workflow ? buildNodeIndex(workflow) : new Map();
    const edgeIndex = workflow ? buildEdgeIndex(workflow) : new Map();
    // 边路径索引拖拽期建一次：整组平移时所有移动节点的邻接边随帧直写（去重），
    // 不再等 pointerup 提交才跳变。
    const pathsByEdge = indexEdgePaths(canvasViewportRef.current ?? document);
    const movedIds = new Set(draft.nodeIds);
    // W0 吸附：整组包围盒对外部节点边/中心/端口候选线吸附；候选集随会话快照。
    const snapLines = workflow ? buildSnapLines(workflow.nodes, movedIds) : EMPTY_SNAP_LINES;
    const viewSize = { width: canvasViewportRef.current?.clientWidth ?? 0, height: canvasViewportRef.current?.clientHeight ?? 0 };
    const groupBox = { x: Infinity, y: Infinity, right: -Infinity, bottom: -Infinity };
    for (const box of draft.startBoxes) {
      const size = nodeIndex.get(box.id)?.box;
      groupBox.x = Math.min(groupBox.x, box.x);
      groupBox.y = Math.min(groupBox.y, box.y);
      groupBox.right = Math.max(groupBox.right, box.x + (size?.width ?? 0));
      groupBox.bottom = Math.max(groupBox.bottom, box.y + (size?.height ?? 0));
    }
    const groupBounds = Number.isFinite(groupBox.x)
      ? { x: groupBox.x, y: groupBox.y, width: groupBox.right - groupBox.x, height: groupBox.bottom - groupBox.y }
      : { x: 0, y: 0, width: 0, height: 0 };
    let pendingGuides: SnapGuides = {};
    let didMove = draft.moved;
    let frame = 0;
    let pending: { x: number; y: number } | null = null;
    let latestDelta = { x: 0, y: 0 };
    function flush() {
      frame = 0;
      if (!pending) return;
      latestDelta = pending;
      pending = null;
      markCanvasInteracting();
      // DOM 直写（与单节点 updateDragDom 同族）：拖动期间只写 transform + 邻接边，
      // up 时一次性 setWorkflow 提交——多选拖拽不再每帧整树重渲。
      const scope = canvasViewportRef.current ?? document;
      const positions = new Map(draft.startBoxes.map((box) => [box.id, { x: box.x + latestDelta.x, y: box.y + latestDelta.y }]));
      for (const box of draft.startBoxes) {
        const card = findNodeCard(scope, box.id);
        if (card) card.style.transform = `translate3d(${box.x + latestDelta.x}px, ${box.y + latestDelta.y}px, 0)`;
      }
      writeSnapGuides(scope, pendingGuides, worldViewportRect(canvasPanRef.current, canvasZoomRef.current || 1, viewSize));
      writeAdjacentEdgePaths(movedIds, positions, nodeIndex, edgeIndex, pathsByEdge);
      writeComposerAnchorOffset(scope, movedIds, latestDelta);
      if (groups.length) {
        // 整组平移时组框跟着走；drop-target 命中只在外置 store 变化时通知 GroupLayer。
        writeGroupFrameOffsets(scope, groups, movedIds, latestDelta);
        const moves: GroupDropMove[] = draft.startBoxes.map((box) => ({ id: box.id, from: { x: box.x, y: box.y }, to: { x: box.x + latestDelta.x, y: box.y + latestDelta.y } }));
        setGroupDropTargetId(findDropTargetGroupId(groups, nodeIndex, moves));
      }
    }
    function move(event: PointerEvent) {
      const zoom = canvasZoomRef.current || 1;
      const dx = (event.clientX - draft.startClientX) / zoom;
      const dy = (event.clientY - draft.startClientY) / zoom;
      if (!didMove && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
        didMove = true;
        // 同单拖：duplicate 的快照推迟到 up 提交。
        if (!draft.duplicate) pushCanvasSnapshot();
      }
      // W0 吸附：整组包围盒对候选线吸附（吸附后的 delta = 命中线位置 − 组盒原位），
      // 未命中的轴回退网格取整。
      const snapped = resolveBoxSnap({ x: groupBounds.x + dx, y: groupBounds.y + dy, width: groupBounds.width, height: groupBounds.height }, snapLines, snapThreshold(zoom));
      const step = gridSnapRef.current ? CANVAS_GRID_SIZE : 1;
      pending = {
        x: snapped.guides.x === undefined ? Math.round(dx / step) * step : snapped.x - groupBounds.x,
        y: snapped.guides.y === undefined ? Math.round(dy / step) * step : snapped.y - groupBounds.y,
      };
      pendingGuides = snapped.guides;
      if (!frame) frame = window.requestAnimationFrame(flush);
    }
    // 与 up() 的 duplicate 分支共用：DOM 直写只是把卡片拖走做预览，delta 清零经 flush 回位。
    function restoreDragPreview() { pending = { x: 0, y: 0 }; pendingGuides = {}; flush(); }
    function keydown(event: KeyboardEvent) {
      // I4：Esc 取消 Alt 多选复制拖拽（不产生副本）。
      if (event.key !== "Escape" || !draft.duplicate) return;
      restoreDragPreview();
      setMultiDragDraft(null);
    }
    function up(event: PointerEvent) {
      if (frame) { window.cancelAnimationFrame(frame); frame = 0; }
      flush();
      if (didMove) {
        const delta = latestDelta;
        // I4 Alt 复制：原件回位、副本组按 delta 落点；拖回起点（≤3px 阈值）不产副本。
        const droppedAtStart = Math.abs(event.clientX - draft.startClientX) <= 3 && Math.abs(event.clientY - draft.startClientY) <= 3;
        if (draft.duplicate) {
          restoreDragPreview();
          if (!droppedAtStart) {
            const positions = new Map(draft.startBoxes.map((box) => [box.id, { x: box.x + delta.x, y: box.y + delta.y }]));
            pushCanvasSnapshot();
            setWorkflow((current) => duplicateWorkflowNodes(current, draft.nodeIds, (node) => positions.get(node.id) ?? { x: node.box.x, y: node.box.y }, { exactPosition: true }).workflow);
          }
        } else {
          // 落点提交 = 平移 + 组归属重算（同单拖语义）。
          const moves: GroupDropMove[] = draft.startBoxes.map((box) => ({ id: box.id, from: { x: box.x, y: box.y }, to: { x: box.x + delta.x, y: box.y + delta.y } }));
          setWorkflow((current) => applyGroupDrop(current, moves));
        }
        suppressPostDragClicks();
      }
      clearGroupFrameOffsets(canvasViewportRef.current ?? document);
      clearComposerAnchorOffsets(canvasViewportRef.current ?? document);
      clearSnapGuides(canvasViewportRef.current ?? document);
      setGroupDropTargetId(null);
      setMultiDragDraft(null);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    window.addEventListener("keydown", keydown);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("keydown", keydown);
      clearGroupFrameOffsets(canvasViewportRef.current ?? document);
      clearComposerAnchorOffsets(canvasViewportRef.current ?? document);
      clearSnapGuides(canvasViewportRef.current ?? document);
      setGroupDropTargetId(null);
    };
  }, [multiDragDraft, setWorkflow, pushCanvasSnapshot, workflow]);
}

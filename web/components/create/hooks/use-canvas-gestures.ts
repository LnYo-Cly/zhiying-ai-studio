"use client";

import { useEffect, type Dispatch, type SetStateAction } from "react";
import { applyGroupDrop, buildEdgeIndex, buildNodeIndex, findDropTargetGroupId, type WorkflowDocument, type WorkflowNodeId, type WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { CANVAS_GRID_SIZE, TEXT_NODE_MIN_HEIGHT, TEXT_NODE_MIN_WIDTH, type DragDraft, type MarqueeDraft, type MultiDragDraft, type PanDraft, type ResizeDraft } from "../canvas/canvas-types";
import { clearComposerAnchorOffsets, clearGroupFrameOffsets, findNodeCard, marqueeHitNodes, writeComposerAnchorOffset, writeGroupFrameOffsets } from "../canvas/canvas-utils";
import { buildCurve, getPortPoint, resizeWorkflowNode } from "../canvas/canvas-utils";
import { EMPTY_SNAP_LINES, buildSnapLines, clearSnapGuides, resolveBoxSnap, snapThreshold, writeSnapGuides, type SnapGuides } from "@/lib/zhiying/canvas-snap";
import { marqueeRectFor, markCanvasInteracting, worldViewportRect } from "../canvas/canvas-viewport-utils";
import { duplicateWorkflowNodes } from "../canvas/duplicate-workflow-nodes";
import { setGroupDropTargetId } from "../canvas/group-drop-target";
import { useCanvasMultiDrag } from "./use-canvas-multi-drag";

type NodeIndex = ReturnType<typeof buildNodeIndex>;
type EdgeIndex = ReturnType<typeof buildEdgeIndex>;

/** 拖拽帧的边路径元素索引：edgeId → 渲染中的 <path> 数组（同一边有可视层+命中层两条）。
 *  拖拽期间边集合不变、元素不重建，索引在拖拽生命周期内有效——此前每帧
 *  querySelectorAll 全量扫 E 条路径重建 Map，是拖拽长任务的主要来源之一。 */
export function indexEdgePaths(scope: ParentNode) {
  const pathsByEdge = new Map<string, SVGPathElement[]>();
  for (const element of Array.from(scope.querySelectorAll<SVGPathElement>("[data-workflow-edge-path]"))) {
    const edgeId = element.getAttribute("data-workflow-edge-path");
    if (!edgeId) continue;
    const bucket = pathsByEdge.get(edgeId);
    if (bucket) bucket.push(element);
    else pathsByEdge.set(edgeId, [element]);
  }
  return pathsByEdge;
}

/** 按 positions 覆盖重算一组节点邻接边的曲线 d（去重、双端同移时两端都取新位）。
 *  单拖/多拖共用：单拖传一个 id，多拖传整组。 */
export function writeAdjacentEdgePaths(nodeIds: Iterable<WorkflowNodeId>, positions: Map<WorkflowNodeId, WorkflowPoint>, nodeIndex: NodeIndex, edgeIndex: EdgeIndex, pathsByEdge: Map<string, SVGPathElement[]>) {
  const nodeAt = (id: WorkflowNodeId) => {
    const node = nodeIndex.get(id);
    const position = positions.get(id);
    return node && position ? { ...node, box: { ...node.box, x: position.x, y: position.y } } : node;
  };
  const seen = new Set<string>();
  for (const nodeId of nodeIds) {
    const adjacency = edgeIndex.get(nodeId);
    if (!adjacency) continue;
    for (const edge of [...adjacency.out, ...adjacency.in]) {
      if (seen.has(edge.id)) continue;
      seen.add(edge.id);
      const source = nodeAt(edge.source.nodeId);
      const target = nodeAt(edge.target.nodeId);
      if (!source || !target) continue;
      const path = buildCurve(getPortPoint(source, "output"), getPortPoint(target, "input"));
      for (const element of pathsByEdge.get(edge.id) ?? []) element.setAttribute("d", path);
    }
  }
}

/** 千节点性能 L2：拖拽帧 DOM 直写改走索引（O(1) 查节点/邻接边/边路径）+ viewport
 *  scope 查询。pathsByEdge 缺省时内部构建（测试/一次性调用路径）；拖拽帧由调用方
 *  传入拖拽期缓存的 indexEdgePaths 结果。
 *  独立导出供查找次数断言测试（不再触发 nodes.find 线性扫）。 */
export function updateDragDom(scope: ParentNode, nodeId: WorkflowNodeId, position: WorkflowPoint, nodeIndex: NodeIndex, edgeIndex: EdgeIndex, pathsByEdge?: Map<string, SVGPathElement[]>) {
  const card = findNodeCard(scope, nodeId);
  if (card) card.style.transform = `translate3d(${position.x}px, ${position.y}px, 0)`;
  if (!nodeIndex.get(nodeId) || !edgeIndex.get(nodeId)) return;
  writeAdjacentEdgePaths([nodeId], new Map([[nodeId, position]]), nodeIndex, edgeIndex, pathsByEdge ?? indexEdgePaths(scope));
}

export function useCanvasGestures({ workflow, setWorkflow, dragDraft, setDragDraft, multiDragDraft, setMultiDragDraft, marqueeDraft, setMarqueeDraft, onMarqueeHit, resizeDraft, setResizeDraft, panDraft, setPanDraft, canvasZoomRef, canvasPanRef, canvasViewportRef, gridSnapRef, panMovedRef, setCanvasPanPosition, applyPanFrame, pushCanvasSnapshot, suppressCanvasClickRef, suppressNodeClickRef }: { workflow?: WorkflowDocument; setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>; dragDraft: DragDraft | null; setDragDraft: Dispatch<SetStateAction<DragDraft | null>>; multiDragDraft: MultiDragDraft | null; setMultiDragDraft: Dispatch<SetStateAction<MultiDragDraft | null>>; marqueeDraft: MarqueeDraft | null; setMarqueeDraft: Dispatch<SetStateAction<MarqueeDraft | null>>; onMarqueeHit: (hit: string[], additive: boolean, base: string[]) => void; resizeDraft: ResizeDraft | null; setResizeDraft: Dispatch<SetStateAction<ResizeDraft | null>>; panDraft: PanDraft | null; setPanDraft: Dispatch<SetStateAction<PanDraft | null>>; canvasZoomRef: { current: number }; canvasPanRef: { current: { x: number; y: number } }; canvasViewportRef: { current: HTMLDivElement | null }; gridSnapRef: { current: boolean }; panMovedRef: { current: boolean }; setCanvasPanPosition: (next: { x: number; y: number }) => void; applyPanFrame: (next: { x: number; y: number }) => void; pushCanvasSnapshot: () => void; suppressCanvasClickRef: { current: boolean }; suppressNodeClickRef: { current: boolean } }) {
  // pointerup → click 顺序：抑制标志留给紧随的 click 消费，避免拖拽落地被当空白/节点点击。
  const suppressPostDragClicks = () => {
    suppressCanvasClickRef.current = true;
    suppressNodeClickRef.current = true;
    window.setTimeout(() => { suppressCanvasClickRef.current = false; suppressNodeClickRef.current = false; }, 0);
  };
  useEffect(() => {
    if (!dragDraft) return;
    const draft = dragDraft;
    // 千节点性能 L2：索引按 effect 生命周期建一次（workflow 变化时 effect 重跑重建），
    // 拖拽每帧 O(1) 查找，不再 O(n) 扫 nodes/edges。workflow 缺席时空索引＝只写卡片 transform。
    const nodeIndex: NodeIndex = workflow ? buildNodeIndex(workflow) : new Map();
    const edgeIndex: EdgeIndex = workflow ? buildEdgeIndex(workflow) : new Map();
    // 边路径索引随拖拽生命周期建一次（拖拽期间边集合不变、元素不重建）——
    // 此前 updateDragDom 每帧全量扫 E 条路径重建 Map。
    const pathsByEdge = indexEdgePaths(canvasViewportRef.current ?? document);
    const groups = workflow?.groups ?? [];
    const movedIds = new Set<WorkflowNodeId>([draft.nodeId]);
    // W0 吸附：候选线随拖拽会话快照一次（拖拽期文档不变）；视口尺寸同理缓存。
    const snapLines = workflow ? buildSnapLines(workflow.nodes, movedIds) : EMPTY_SNAP_LINES;
    const viewSize = { width: canvasViewportRef.current?.clientWidth ?? 0, height: canvasViewportRef.current?.clientHeight ?? 0 };
    let pendingGuides: SnapGuides = {};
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
      markCanvasInteracting();
      const scope = canvasViewportRef.current ?? document;
      updateDragDom(scope, draft.nodeId, position, nodeIndex, edgeIndex, pathsByEdge);
      writeSnapGuides(scope, pendingGuides, worldViewportRect(canvasPanRef.current, canvasZoomRef.current || 1, viewSize));
      const delta = { x: position.x - draft.startX, y: position.y - draft.startY };
      writeComposerAnchorOffset(scope, movedIds, delta);
      if (groups.length) {
        writeGroupFrameOffsets(scope, groups, movedIds, delta);
        setGroupDropTargetId(findDropTargetGroupId(groups, nodeIndex, [{ id: draft.nodeId, from: { x: draft.startX, y: draft.startY }, to: position }]));
      }
    }
    function move(event: PointerEvent) {
      const zoom = canvasZoomRef.current || 1;
      const dx = (event.clientX - draft.startClientX) / zoom;
      const dy = (event.clientY - draft.startClientY) / zoom;
      if (!didMove && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
        didMove = true;
        // Alt 复制拖到 up 提交时才压快照：Esc/回起点取消不留多余 undo 项。
        if (!draft.duplicate) pushCanvasSnapshot();
      }
      const rawX = draft.startX + dx;
      const rawY = draft.startY + dy;
      // W0 吸附：节点边/中心/端口候选线优先，未命中的轴回退网格取整（吸附阈值随 zoom）。
      const draggedBox = nodeIndex.get(draft.nodeId)?.box;
      const snapped = resolveBoxSnap({ x: rawX, y: rawY, width: draggedBox?.width ?? 0, height: draggedBox?.height ?? 0 }, snapLines, snapThreshold(zoom));
      const step = gridSnapRef.current ? CANVAS_GRID_SIZE : 1;
      pending = {
        x: snapped.guides.x === undefined ? Math.round(rawX / step) * step : snapped.x,
        y: snapped.guides.y === undefined ? Math.round(rawY / step) * step : snapped.y,
      };
      pendingGuides = snapped.guides;
      if (!frame) frame = window.requestAnimationFrame(flush);
    }
    // Alt 复制的预览是 DOM 直写——原件从未进 workflow，提交/取消都经 flush 把卡片和邻接边写回起点。
    function restoreDragPreview() { pending = { x: draft.startX, y: draft.startY }; pendingGuides = {}; flush(); }
    function keydown(event: KeyboardEvent) {
      // I4：Esc 取消 Alt 复制拖拽（不产生副本）。
      if (event.key !== "Escape" || !draft.duplicate) return;
      restoreDragPreview();
      setDragDraft(null);
    }
    function up(event: PointerEvent) {
      if (frame) window.cancelAnimationFrame(frame);
      flush();
      if (didMove) {
        // I4 Alt 复制：原件回位、副本落在松手点；拖回起点（≤3px 阈值）不产副本。
        const droppedAtStart = Math.abs(event.clientX - draft.startClientX) <= 3 && Math.abs(event.clientY - draft.startClientY) <= 3;
        if (draft.duplicate) {
          const drop = latestPosition;
          restoreDragPreview();
          if (!droppedAtStart) {
            pushCanvasSnapshot();
            setWorkflow((current) => duplicateWorkflowNodes(current, [draft.nodeId], () => drop, { exactPosition: true }).workflow);
          }
        } else {
          // 落点提交 = 移动 + 组归属重算（中心点在组框内入组/在外移出，24px 内衬钳制）。
          setWorkflow((current) => applyGroupDrop(current, [{ id: draft.nodeId, from: { x: draft.startX, y: draft.startY }, to: latestPosition }]));
        }
        suppressPostDragClicks();
      }
      clearGroupFrameOffsets(canvasViewportRef.current ?? document);
      clearComposerAnchorOffsets(canvasViewportRef.current ?? document);
      clearSnapGuides(canvasViewportRef.current ?? document);
      setGroupDropTargetId(null);
      setDragDraft(null);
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
      markCanvasInteracting();
      // DOM 直写：拖动期间只写卡宽高（外层定位 div + 内层 article 同步），
      // up 时一次性 setWorkflow 提交。
      const card = findNodeCard(canvasViewportRef.current ?? document, draft.nodeId);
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
        suppressPostDragClicks();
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
    function flush() { frame = 0; if (pending) { markCanvasInteracting(); applyPanFrame(pending); pending = null; } }
    function move(event: PointerEvent) { const dx = event.clientX - draft.startClientX; const dy = event.clientY - draft.startClientY; const moved = draft.moved || Math.abs(dx) > 3 || Math.abs(dy) > 3; panMovedRef.current ||= moved; pending = { x: draft.startPanX + dx, y: draft.startPanY + dy }; if (!frame) frame = window.requestAnimationFrame(flush); if (moved !== draft.moved) setPanDraft((current) => current ? { ...current, moved } : current); }
    function up() { if (frame) window.cancelAnimationFrame(frame); if (pending) { applyPanFrame(pending); pending = null; } setCanvasPanPosition(canvasPanRef.current); if (panMovedRef.current) { suppressCanvasClickRef.current = true; window.setTimeout(() => { suppressCanvasClickRef.current = false; }, 0); } setPanDraft(null); }
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up, { once: true }); return () => { if (frame) window.cancelAnimationFrame(frame); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [panDraft]);

  // 多选拖动：抽到 use-canvas-multi-drag（与单拖共用组归属/Alt 复制语义）。
  useCanvasMultiDrag({ workflow, setWorkflow, multiDragDraft, setMultiDragDraft, canvasZoomRef, canvasPanRef, canvasViewportRef, gridSnapRef, pushCanvasSnapshot, suppressPostDragClicks });

  // 框选：选框几何 + 命中标记全走 DOM 直写（data-canvas-marquee / data-marquee-hit），
  // 松手才把最终命中集合一次性提交 React——此前每帧 onMarqueeHit 全量重渲选中态。
  useEffect(() => {
    if (!marqueeDraft) return;
    const draft = marqueeDraft;
    let frame = 0;
    let pending = { x: draft.currentClientX, y: draft.currentClientY };
    let moved = false;
    const markedIds = new Set<string>();
    const scopeEl = (): ParentNode => {
      const viewport = canvasViewportRef.current;
      return viewport && typeof viewport.querySelectorAll === "function" ? viewport : document;
    };
    function worldRectAt(x: number, y: number) {
      const viewport = canvasViewportRef.current;
      if (!viewport) return null;
      const rect = viewport.getBoundingClientRect();
      const zoom = canvasZoomRef.current || 1;
      const pan = canvasPanRef.current;
      return {
        x: (Math.min(draft.startClientX, x) - rect.left - pan.x) / zoom,
        y: (Math.min(draft.startClientY, y) - rect.top - pan.y) / zoom,
        width: Math.abs(x - draft.startClientX) / zoom,
        height: Math.abs(y - draft.startClientY) / zoom,
      };
    }
    function writeHitMarks(ids: string[]) {
      const next = new Set(ids);
      const scope = scopeEl();
      for (const id of markedIds) if (!next.has(id)) { findNodeCard(scope, id as WorkflowNodeId)?.removeAttribute("data-marquee-hit"); markedIds.delete(id); }
      for (const id of next) if (!markedIds.has(id)) { findNodeCard(scope, id as WorkflowNodeId)?.setAttribute("data-marquee-hit", "1"); markedIds.add(id); }
    }
    function clearHitMarks() {
      const scope = scopeEl();
      for (const id of markedIds) findNodeCard(scope, id as WorkflowNodeId)?.removeAttribute("data-marquee-hit");
      markedIds.clear();
    }
    function flush() {
      frame = 0;
      const rect = marqueeRectFor(canvasViewportRef, { startClientX: draft.startClientX, startClientY: draft.startClientY, currentClientX: pending.x, currentClientY: pending.y });
      const marquee = canvasViewportRef.current?.querySelector?.<HTMLElement>("[data-canvas-marquee]");
      if (marquee && rect) {
        marquee.style.left = `${rect.left}px`;
        marquee.style.top = `${rect.top}px`;
        marquee.style.width = `${rect.width}px`;
        marquee.style.height = `${rect.height}px`;
      }
      markCanvasInteracting();
      const worldRect = worldRectAt(pending.x, pending.y);
      if (worldRect) writeHitMarks(marqueeHitNodes(workflow?.nodes ?? [], worldRect));
    }
    function move(event: PointerEvent) {
      if (event.buttons === 0) { setMarqueeDraft(null); return; }
      if (!moved && (Math.abs(event.clientX - draft.startClientX) > 3 || Math.abs(event.clientY - draft.startClientY) > 3)) moved = true;
      pending = { x: event.clientX, y: event.clientY };
      if (!frame) frame = window.requestAnimationFrame(flush);
    }
    function up() {
      // 命中只在 rAF 回调里算；先按最终坐标补算一次，再取消挂起帧（快速拖选不丢命中）。
      if (frame) { window.cancelAnimationFrame(frame); frame = 0; }
      const worldRect = worldRectAt(pending.x, pending.y);
      const hit = worldRect ? marqueeHitNodes(workflow?.nodes ?? [], worldRect) : [];
      clearHitMarks();
      if (moved) {
        onMarqueeHit(hit, draft.additive, draft.base);
        // 事件顺序是 pointerup → click，setTimeout(0) 会在 click 之前清掉标志，
        // 于是背景 click 把刚框好的选区当空白点击清空。交给 click 自己消费一次。
        suppressCanvasClickRef.current = true;
        // 慢速仔细框选的终点常落在节点上：节点 click 走 selectNode 会把多选顶成单选，
        // 表现为「框得慢不生效、框得快（终点在空白）正常」。两个标志一起压。
        suppressNodeClickRef.current = true;
        // 兜底：若这次松手后没有 click 到达，标志不能长期留 true，
        // 否则下一次真正的点击会被它吃掉。
        window.setTimeout(() => { suppressCanvasClickRef.current = false; suppressNodeClickRef.current = false; }, 400);
      }
      setMarqueeDraft(null);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      clearHitMarks();
    };
  }, [marqueeDraft, workflow, onMarqueeHit]);
}

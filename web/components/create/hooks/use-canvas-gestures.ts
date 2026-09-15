"use client";

import { useEffect, type Dispatch, type SetStateAction } from "react";
import { applyGroupDrop, buildEdgeIndex, buildNodeIndex, findDropTargetGroupId, type GroupDropMove, type WorkflowDocument, type WorkflowNodeId, type WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { CANVAS_GRID_SIZE, TEXT_NODE_MIN_HEIGHT, TEXT_NODE_MIN_WIDTH, type DragDraft, type MarqueeDraft, type MultiDragDraft, type PanDraft, type ResizeDraft } from "../canvas/canvas-types";
import { clearGroupFrameOffsets, marqueeHitNodes, writeGroupFrameOffsets } from "../canvas/canvas-utils";
import { buildCurve, getPortPoint, resizeWorkflowNode } from "../canvas/canvas-utils";
import { duplicateWorkflowNodes } from "../canvas/duplicate-workflow-nodes";
import { setGroupDropTargetId } from "../canvas/group-drop-target";

type NodeIndex = ReturnType<typeof buildNodeIndex>;
type EdgeIndex = ReturnType<typeof buildEdgeIndex>;

function findNodeCard(scope: ParentNode, nodeId: WorkflowNodeId) {
  return Array.from(scope.querySelectorAll<HTMLElement>("[data-node-card]")).find((element) => element.dataset.nodeId === nodeId);
}

/** 千节点性能 L2：拖拽帧 DOM 直写改走索引（O(1) 查节点/邻接边）+ viewport scope
 *  查询（此前 document 全局扫，且每条邻接边全量扫一遍路径元素，O(E²)）。
 *  独立导出供查找次数断言测试（不再触发 nodes.find 线性扫）。 */
export function updateDragDom(scope: ParentNode, nodeId: WorkflowNodeId, position: WorkflowPoint, nodeIndex: NodeIndex, edgeIndex: EdgeIndex) {
  const card = findNodeCard(scope, nodeId);
  if (card) card.style.transform = `translate3d(${position.x}px, ${position.y}px, 0)`;
  const movedNode = nodeIndex.get(nodeId);
  const adjacency = edgeIndex.get(nodeId);
  if (!movedNode || !adjacency) return;
  const previewNode = { ...movedNode, box: { ...movedNode.box, x: position.x, y: position.y } };
  const pathsByEdge = new Map<string, SVGPathElement[]>();
  for (const element of Array.from(scope.querySelectorAll<SVGPathElement>("[data-workflow-edge-path]"))) {
    const edgeId = element.getAttribute("data-workflow-edge-path");
    if (!edgeId) continue;
    const bucket = pathsByEdge.get(edgeId);
    if (bucket) bucket.push(element);
    else pathsByEdge.set(edgeId, [element]);
  }
  for (const edge of adjacency.in.length ? [...adjacency.out, ...adjacency.in] : adjacency.out) {
    const source = edge.source.nodeId === nodeId ? previewNode : nodeIndex.get(edge.source.nodeId);
    const target = edge.target.nodeId === nodeId ? previewNode : nodeIndex.get(edge.target.nodeId);
    if (!source || !target) continue;
    const path = buildCurve(getPortPoint(source, "output"), getPortPoint(target, "input"));
    for (const element of pathsByEdge.get(edge.id) ?? []) element.setAttribute("d", path);
  }
}

export function useCanvasGestures({ workflow, setWorkflow, dragDraft, setDragDraft, multiDragDraft, setMultiDragDraft, marqueeDraft, setMarqueeDraft, onMarqueeHit, resizeDraft, setResizeDraft, panDraft, setPanDraft, canvasZoomRef, canvasPanRef, canvasViewportRef, gridSnapRef, panMovedRef, setCanvasPanPosition, applyPanFrame, pushCanvasSnapshot, suppressCanvasClickRef, suppressNodeClickRef, setBanner }: { workflow?: WorkflowDocument; setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>; dragDraft: DragDraft | null; setDragDraft: Dispatch<SetStateAction<DragDraft | null>>; multiDragDraft: MultiDragDraft | null; setMultiDragDraft: Dispatch<SetStateAction<MultiDragDraft | null>>; marqueeDraft: MarqueeDraft | null; setMarqueeDraft: Dispatch<SetStateAction<MarqueeDraft | null>>; onMarqueeHit: (hit: string[], additive: boolean, base: string[]) => void; resizeDraft: ResizeDraft | null; setResizeDraft: Dispatch<SetStateAction<ResizeDraft | null>>; panDraft: PanDraft | null; setPanDraft: Dispatch<SetStateAction<PanDraft | null>>; canvasZoomRef: { current: number }; canvasPanRef: { current: { x: number; y: number } }; canvasViewportRef: { current: HTMLDivElement | null }; gridSnapRef: { current: boolean }; panMovedRef: { current: boolean }; setCanvasPanPosition: (next: { x: number; y: number }) => void; applyPanFrame: (next: { x: number; y: number }) => void; pushCanvasSnapshot: () => void; suppressCanvasClickRef: { current: boolean }; suppressNodeClickRef: { current: boolean }; setBanner: (value: string) => void }) {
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
    const groups = workflow?.groups ?? [];
    const movedIds = new Set<WorkflowNodeId>([draft.nodeId]);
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
      const scope = canvasViewportRef.current ?? document;
      updateDragDom(scope, draft.nodeId, position, nodeIndex, edgeIndex);
      if (groups.length) {
        writeGroupFrameOffsets(scope, groups, movedIds, { x: position.x - draft.startX, y: position.y - draft.startY });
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
      const step = gridSnapRef.current ? CANVAS_GRID_SIZE : 1;
      pending = { x: Math.round((draft.startX + dx) / step) * step, y: Math.round((draft.startY + dy) / step) * step };
      if (!frame) frame = window.requestAnimationFrame(flush);
    }
    // Alt 复制的预览是 DOM 直写——原件从未进 workflow，提交/取消都经 flush 把卡片和邻接边写回起点。
    function restoreDragPreview() { pending = { x: draft.startX, y: draft.startY }; flush(); }
    function keydown(event: KeyboardEvent) {
      // I4：Esc 取消 Alt 复制拖拽（不产生副本）。
      if (event.key !== "Escape" || !draft.duplicate) return;
      restoreDragPreview();
      setBanner("已取消复制。");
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
            setBanner(`已复制 ${draft.title}。`);
          }
        } else {
          // 落点提交 = 移动 + 组归属重算（中心点在组框内入组/在外移出，24px 内衬钳制）。
          setWorkflow((current) => applyGroupDrop(current, [{ id: draft.nodeId, from: { x: draft.startX, y: draft.startY }, to: latestPosition }]));
          setBanner(`已移动 ${draft.title}。`);
        }
        suppressPostDragClicks();
      }
      clearGroupFrameOffsets(canvasViewportRef.current ?? document);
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

  // 多选拖动：整组按 delta 平移（snap 作用于组），rAF 内 DOM 直写，up 时一次 setWorkflow 提交
  useEffect(() => {
    if (!multiDragDraft) return;
    const draft = multiDragDraft;
    const groups = workflow?.groups ?? [];
    const nodeIndex: NodeIndex = workflow ? buildNodeIndex(workflow) : new Map();
    const movedIds = new Set(draft.nodeIds);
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
      const scope = canvasViewportRef.current ?? document;
      for (const box of draft.startBoxes) {
        const card = findNodeCard(scope, box.id);
        if (card) card.style.transform = `translate3d(${box.x + latestDelta.x}px, ${box.y + latestDelta.y}px, 0)`;
      }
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
      const step = gridSnapRef.current ? CANVAS_GRID_SIZE : 1;
      pending = { x: Math.round(dx / step) * step, y: Math.round(dy / step) * step };
      if (!frame) frame = window.requestAnimationFrame(flush);
    }
    // 与 up() 的 duplicate 分支共用：DOM 直写只是把卡片拖走做预览，delta 清零经 flush 回位。
    function restoreDragPreview() { pending = { x: 0, y: 0 }; flush(); }
    function keydown(event: KeyboardEvent) {
      // I4：Esc 取消 Alt 多选复制拖拽（不产生副本）。
      if (event.key !== "Escape" || !draft.duplicate) return;
      restoreDragPreview();
      setBanner("已取消复制。");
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
            setBanner(`已复制 ${draft.nodeIds.length} 个节点。`);
          }
        } else {
          // 落点提交 = 平移 + 组归属重算（同单拖语义）。
          const moves: GroupDropMove[] = draft.startBoxes.map((box) => ({ id: box.id, from: { x: box.x, y: box.y }, to: { x: box.x + delta.x, y: box.y + delta.y } }));
          setWorkflow((current) => applyGroupDrop(current, moves));
          setBanner(`已移动 ${draft.nodeIds.length} 个节点。`);
        }
        suppressPostDragClicks();
      }
      clearGroupFrameOffsets(canvasViewportRef.current ?? document);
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
      setGroupDropTargetId(null);
    };
  }, [multiDragDraft, setWorkflow, pushCanvasSnapshot, workflow]);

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
      if (event.buttons === 0) { setMarqueeDraft(null); return; }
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

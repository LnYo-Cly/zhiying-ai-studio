"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { getWorkflowVisibleNodes, organizeWorkflowCanvasLayout, type WorkflowBox, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { CANVAS_MAX_ZOOM, CANVAS_MIN_ZOOM, DEFAULT_CANVAS_PAN, interpolateCanvasView, type CanvasView } from "../canvas/canvas-types";
import { clamp } from "../canvas/canvas-utils";
import { applyCanvasGridBackground, markCanvasInteracting, projectMiniMap, type MiniMapProjection } from "../canvas/canvas-viewport-utils";
import { writeCanvasZoomTier } from "@/lib/zhiying/canvas-zoom-tier";

type Args = {
  workflow: WorkflowDocument;
  gridSnap: boolean;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  onPushSnapshot: () => void;
};

const EMPTY_NODES: WorkflowNode[] = [];

/** 「整理画布」确认条：整理前逐节点坐标快照 + 10s 无操作默认保留（LibTV §20.1）。 */
export type OrganizeConfirm = { previousBoxes: Map<WorkflowNodeId, WorkflowBox> };

export function useCanvasViewport({ workflow, gridSnap, setWorkflow, onPushSnapshot }: Args) {
  // 视口按项目持久化（localStorage，契约：视图状态分层）。初始 state 必须是默认值：
  // 渲染期读 localStorage 会让 SSR HTML 与 client 首渲染不一致（hydration mismatch）；
  // 恢复统一交给文档加载完成后的 restoreCanvasViewport（canvas-workspace 装配时调用）。
  const [canvasZoom, setCanvasZoom] = useState(1);
  const [canvasPan, setCanvasPan] = useState(DEFAULT_CANVAS_PAN);
  const [zoomInputValue, setZoomInputValue] = useState("");
  const [organizeConfirm, setOrganizeConfirm] = useState<OrganizeConfirm | null>(null);
  const canvasRootRef = useRef<HTMLDivElement | null>(null);
  const canvasGridRef = useRef<HTMLDivElement | null>(null);
  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  // 视口几何缓存：滚轮缩放每 tick 曾 getBoundingClientRect 强制同步布局；
  // ResizeObserver 维护缓存，渲染循环里只做属性读取。
  const viewportRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  const miniMapSvgRef = useRef<SVGSVGElement | null>(null);
  const miniMapMaskRef = useRef<SVGPathElement | null>(null);
  const canvasZoomRef = useRef(1);
  const canvasPanRef = useRef(DEFAULT_CANVAS_PAN);
  const canvasAnimationRef = useRef<{ cancel: () => void } | null>(null);
  const gridSnapRef = useRef(false);
  const spacePressedRef = useRef(false);
  const panMovedRef = useRef(false);
  const miniMapDraggingRef = useRef(false);
  const miniMapDragRef = useRef<{ rect: DOMRect; frame: number; pendingClientX: number; pendingClientY: number } | null>(null);
  // 渲染期同步最新 workflow：「还原整理」需要在用户可能已做后续改动的当前文档上回填坐标。
  const workflowRef = useRef(workflow);
  workflowRef.current = workflow;

  useEffect(() => { canvasZoomRef.current = canvasZoom; setZoomInputValue(`${Math.round(canvasZoom * 100)}%`); }, [canvasZoom]);
  useEffect(() => {
    if (!workflow.projectId) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(viewportKey(workflow.projectId), JSON.stringify({ zoom: canvasZoomRef.current, panX: canvasPanRef.current.x, panY: canvasPanRef.current.y }));
      } catch {
        // 写入失败：视口仅本次会话生效
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [canvasZoom, canvasPan, workflow.projectId]);
  useEffect(() => { gridSnapRef.current = gridSnap; }, [gridSnap]);

  function getMiniMapProjection(pan = canvasPan, zoom = canvasZoom, nodeBounds: { left: number; top: number; right: number; bottom: number } | null | undefined = miniMapBoundsRef.current): MiniMapProjection {
    const viewport = canvasViewportRef.current;
    // 有记忆化包围盒时跳过 O(n) 节点扫描（projectMiniMap 只在 bounds 缺席时才用 nodes）。
    return projectMiniMap({ nodes: nodeBounds ? EMPTY_NODES : getWorkflowVisibleNodes(workflow), pan, zoom, viewportWidth: viewport?.clientWidth || 1280, viewportHeight: viewport?.clientHeight || 720, nodeBounds });
  }

  const miniMapWidth = 150;
  const miniMapHeight = 110;
  // 千节点性能：小地图世界包围盒按 workflow 记忆化——平移/缩放帧的投影计算
  // 不再每帧 O(n) 重扫全部节点（此前是滚轮平移的最大单项开销）。
  // 注意顺序：必须先于 miniMapProjection 的 useMemo 初始化（getMiniMapProjection 默认参数引用它）。
  const miniMapBounds = useMemo(() => {
    const nodes = getWorkflowVisibleNodes(workflow);
    if (!nodes.length) return null;
    return {
      left: Math.min(...nodes.map((node) => node.box.x)),
      top: Math.min(...nodes.map((node) => node.box.y)),
      right: Math.max(...nodes.map((node) => node.box.x + node.box.width)),
      bottom: Math.max(...nodes.map((node) => node.box.y + node.box.height)),
    };
  }, [workflow]);
  // 渲染期同步到 ref：滚轮 effect（[] deps）闭包里的帧路径也能读到最新包围盒。
  const miniMapBoundsRef = useRef(miniMapBounds);
  miniMapBoundsRef.current = miniMapBounds;
  const miniMapProjection = useMemo(() => getMiniMapProjection(), [workflow, canvasPan, canvasZoom, miniMapBounds]);

  // 视口几何缓存维护（RO；首帧未观测到时各消费方回退一次性 getBoundingClientRect）。
  useEffect(() => {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;
    const measure = () => { const r = viewport.getBoundingClientRect(); viewportRectRef.current = { left: r.left, top: r.top, width: r.width, height: r.height }; };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  function viewportRect() {
    return viewportRectRef.current ?? canvasViewportRef.current?.getBoundingClientRect() ?? null;
  }

  function applyCanvasPanVisual(next: { x: number; y: number }) {
    canvasPanRef.current = next;
    const zoom = canvasZoomRef.current || 1;
    const root = canvasRootRef.current;
    if (root) {
      root.style.transform = `translate3d(${next.x}px, ${next.y}px, 0) scale(${zoom})`;
      // 反缩放消费者（端口/标题栏/边控件）走 CSS 变量：live 帧更新即时生效，
      // 不用等 150ms 后的 React state 提交，也不会每 tick 全树重渲。
      root.style.setProperty("--canvas-zoom", String(zoom));
      root.style.setProperty("--canvas-inv-zoom", String(1 / zoom));
    }
    // 缩放分级（D）：命令式帧路径也要即时换档（far<0.35 / mid<0.6 / near）。
    writeCanvasZoomTier(canvasViewportRef.current, zoom);
    applyCanvasGridBackground(canvasGridRef.current, next, zoom);
    markCanvasInteracting();
    // 小地图关闭时两个 ref 都为 null：跳过整段投影计算（含 maskPath 大字符串拼接）。
    if (!miniMapSvgRef.current && !miniMapMaskRef.current) return;
    const projection = getMiniMapProjection(next, zoom, miniMapBoundsRef.current);
    miniMapSvgRef.current?.setAttribute("viewBox", `${projection.worldLeft} ${projection.worldTop} ${projection.worldWidth} ${projection.worldHeight}`);
    miniMapMaskRef.current?.setAttribute("d", projection.maskPath);
  }

  function setCanvasPanPosition(next: { x: number; y: number }) { applyCanvasPanVisual(next); setCanvasPan(next); }

  // 平移帧路径（滚轮/拖拽每帧调用）：只走命令式直写（root transform 与小地图都已直写），
  // state 由尾随 debounce 提交——否则每个滚轮事件都全量重渲染画布，节点多时明显卡顿。
  // 视觉不受影响：CanvasStage 每次渲染以 canvasPanRef 重申 transform（ref 是事实源）。
  const panCommitTimerRef = useRef(0);
  function panFrame(next: { x: number; y: number }) {
    applyCanvasPanVisual(next);
    if (panCommitTimerRef.current) window.clearTimeout(panCommitTimerRef.current);
    panCommitTimerRef.current = window.setTimeout(() => {
      panCommitTimerRef.current = 0;
      setCanvasPan({ x: canvasPanRef.current.x, y: canvasPanRef.current.y });
    }, 150);
  }

  // 缩放帧路径（Ctrl+滚轮/触控板捏合每 tick 调用）：与 panFrame 同族——命令式直写
  // root transform + 网格 pattern/dot + 小地图，state 尾随 debounce 提交。此前每 tick
  // setCanvasZoom+setCanvasPan 全量重渲（千节点时每 tick 全树 diff），现只在停手后提交一次。
  // CanvasStage 渲染后以 ref 重申 transform 与 pattern 属性（ref 是事实源）。
  const zoomCommitTimerRef = useRef(0);
  function zoomFrame(nextZoom: number, clientX: number, clientY: number) {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;
    const currentZoom = canvasZoomRef.current || 1;
    const clamped = clamp(Number(nextZoom.toFixed(4)), CANVAS_MIN_ZOOM, CANVAS_MAX_ZOOM);
    if (clamped === currentZoom) return;
    const rect = viewportRect();
    if (!rect) return;
    const pointerX = clientX - rect.left;
    const pointerY = clientY - rect.top;
    const pan = canvasPanRef.current;
    const worldX = (pointerX - pan.x) / currentZoom;
    const worldY = (pointerY - pan.y) / currentZoom;
    applyCanvasViewVisual({ panX: pointerX - worldX * clamped, panY: pointerY - worldY * clamped, zoom: clamped });
    if (zoomCommitTimerRef.current) window.clearTimeout(zoomCommitTimerRef.current);
    zoomCommitTimerRef.current = window.setTimeout(() => {
      zoomCommitTimerRef.current = 0;
      setCanvasZoom(canvasZoomRef.current);
      setCanvasPan({ x: canvasPanRef.current.x, y: canvasPanRef.current.y });
    }, 150);
  }

  function cancelCanvasAnimation(commitState = true) {
    const animation = canvasAnimationRef.current;
    if (!animation) return;
    canvasAnimationRef.current = null;
    animation.cancel();
    if (commitState) { setCanvasZoom(canvasZoomRef.current); setCanvasPan({ ...canvasPanRef.current }); }
  }

  function applyCanvasViewVisual(view: CanvasView) {
    canvasZoomRef.current = view.zoom;
    applyCanvasPanVisual({ x: view.panX, y: view.panY });
  }

  function animateCanvasView(target: CanvasView, durationMs: number) {
    cancelCanvasAnimation();
    const from = { panX: canvasPanRef.current.x, panY: canvasPanRef.current.y, zoom: canvasZoomRef.current };
    if (Math.abs(target.panX - from.panX) < 0.5 && Math.abs(target.panY - from.panY) < 0.5 && Math.abs(target.zoom - from.zoom) < 1e-3) return;
    const viewport = canvasViewportRef.current;
    const interpolate = interpolateCanvasView(from, target, viewport?.clientWidth || 1, viewport?.clientHeight || 1);
    const start = performance.now();
    let rafId: number | undefined;
    let cancelled = false;
    const cancel = () => { cancelled = true; if (rafId !== undefined) window.cancelAnimationFrame(rafId); };
    canvasAnimationRef.current = { cancel };
    const tick = (now: number) => {
      if (cancelled) return;
      const t = Math.min(1, (now - start) / Math.max(1, durationMs));
      applyCanvasViewVisual(interpolate(t));
      if (t < 1) rafId = window.requestAnimationFrame(tick);
      else { canvasAnimationRef.current = null; setCanvasZoom(target.zoom); setCanvasPan({ x: target.panX, y: target.panY }); }
    };
    rafId = window.requestAnimationFrame(tick);
  }

  function canvasPanAtWorldPoint(x: number, y: number) {
    const rect = viewportRect();
    if (!rect) return null;
    const zoom = canvasZoomRef.current || 1;
    return { x: rect.width / 2 - x * zoom, y: rect.height / 2 - y * zoom };
  }

  function miniMapWorldPoint(clientX: number, clientY: number, rect: DOMRect) {
    const projection = getMiniMapProjection(canvasPanRef.current, canvasZoomRef.current);
    return { x: projection.worldLeft + clamp((clientX - rect.left) / rect.width, 0, 1) * projection.worldWidth, y: projection.worldTop + clamp((clientY - rect.top) / rect.height, 0, 1) * projection.worldHeight };
  }

  function handleMiniMapPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    event.preventDefault(); event.stopPropagation(); cancelCanvasAnimation(); miniMapDraggingRef.current = true; event.currentTarget.setPointerCapture(event.pointerId);
    const rect = event.currentTarget.getBoundingClientRect();
    miniMapDragRef.current = { rect, frame: 0, pendingClientX: event.clientX, pendingClientY: event.clientY };
    const point = miniMapWorldPoint(event.clientX, event.clientY, rect); const next = canvasPanAtWorldPoint(point.x, point.y); if (next) setCanvasPanPosition(next);
  }

  function handleMiniMapPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = miniMapDragRef.current;
    if (!miniMapDraggingRef.current || !drag) return;
    event.preventDefault(); event.stopPropagation(); drag.pendingClientX = event.clientX; drag.pendingClientY = event.clientY;
    if (!drag.frame) drag.frame = window.requestAnimationFrame(() => { const current = miniMapDragRef.current; if (!current) return; current.frame = 0; const point = miniMapWorldPoint(current.pendingClientX, current.pendingClientY, current.rect); const next = canvasPanAtWorldPoint(point.x, point.y); if (next) applyCanvasPanVisual(next); });
  }

  function handleMiniMapPointerUp(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = miniMapDragRef.current;
    if (drag?.frame) window.cancelAnimationFrame(drag.frame);
    if (drag) { const point = miniMapWorldPoint(drag.pendingClientX, drag.pendingClientY, drag.rect); const next = canvasPanAtWorldPoint(point.x, point.y); if (next) applyCanvasPanVisual(next); }
    miniMapDraggingRef.current = false; miniMapDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    setCanvasPanPosition(canvasPanRef.current);
  }

  function zoomAroundPoint(nextZoom: number, clientX: number, clientY: number, durationMs = 0) {
    const viewport = canvasViewportRef.current; if (!viewport) return;
    const currentZoom = canvasZoomRef.current; const clamped = clamp(Number(nextZoom.toFixed(2)), CANVAS_MIN_ZOOM, CANVAS_MAX_ZOOM); if (clamped === currentZoom && durationMs <= 0) return;
    const rect = viewportRect() ?? viewport.getBoundingClientRect(); const pointerX = clientX - rect.left; const pointerY = clientY - rect.top; const pan = canvasPanRef.current;
    const worldX = (pointerX - pan.x) / currentZoom; const worldY = (pointerY - pan.y) / currentZoom; const targetPan = { x: pointerX - worldX * clamped, y: pointerY - worldY * clamped };
    if (durationMs > 0) animateCanvasView({ panX: targetPan.x, panY: targetPan.y, zoom: clamped }, durationMs); else { canvasZoomRef.current = clamped; setCanvasZoom(clamped); setCanvasPanPosition(targetPan); }
  }

  function changeCanvasZoom(delta: number) { const rect = viewportRect(); if (!rect) return; zoomAroundPoint(canvasZoomRef.current + delta, rect.left + rect.width / 2, rect.top + rect.height / 2, 200); }
  function resetCanvasZoom() { const rect = viewportRect(); if (!rect) return; zoomAroundPoint(1, rect.left + rect.width / 2, rect.top + rect.height / 2, 300); }

  function fitCanvas(target: WorkflowDocument | readonly WorkflowNodeId[] = workflow) {
    const viewport = canvasViewportRef.current; if (!viewport) return;
    const rect = viewportRect();
    const viewportWidth = rect?.width ?? viewport.clientWidth; const viewportHeight = rect?.height ?? viewport.clientHeight;
    // 影策 +3：target 兼容选中节点 id 数组——按键侧从节点卡 DOM 取 id，文档过滤在本层完成。
    // 用 `"nodes" in target` 而不是 Array.isArray：readonly 数组不会从联合里被排除。
    const source: WorkflowDocument = "nodes" in target
      ? target
      : { ...workflow, nodes: workflow.nodes.filter((node) => (target as readonly WorkflowNodeId[]).includes(node.id)) };
    const nodes = getWorkflowVisibleNodes(source);
    if (!nodes.length) { animateCanvasView({ panX: viewportWidth / 2, panY: viewportHeight / 2, zoom: 1 }, 300); return; }
    const left = Math.min(...nodes.map((node) => node.box.x)); const top = Math.min(...nodes.map((node) => node.box.y)); const right = Math.max(...nodes.map((node) => node.box.x + node.box.width)); const bottom = Math.max(...nodes.map((node) => node.box.y + node.box.height));
    const width = Math.max(1, right - left); const height = Math.max(1, bottom - top); const padding = 96; const nextZoom = clamp(Math.min((viewportWidth - padding * 2) / width, (viewportHeight - padding * 2) / height), CANVAS_MIN_ZOOM, CANVAS_MAX_ZOOM); const centerX = (left + right) / 2; const centerY = (top + bottom) / 2;
    animateCanvasView({ panX: viewportWidth / 2 - centerX * nextZoom, panY: viewportHeight / 2 - centerY * nextZoom, zoom: nextZoom }, 300);
  }

  function organizeCanvas() {
    const laidOut = organizeWorkflowCanvasLayout(workflow);
    if (laidOut !== workflow) {
      // 还原快照来源：整理前逐节点 box 记录（undo 栈的全档快照是另一路保险）。
      const previousBoxes = new Map(workflow.nodes.map((node) => [node.id, node.box] as const));
      const next = { ...laidOut, updatedAt: new Date().toISOString() };
      onPushSnapshot(); setWorkflow(next); fitCanvas(next);
      setOrganizeConfirm({ previousBoxes });
    } else fitCanvas();
  }

  /** 确认条「还原」：把整理前坐标回填到当前文档——只动 box，整理后新增的节点/改动不丢。 */
  function restoreOrganizedLayout() {
    const pending = organizeConfirm;
    if (!pending) return;
    setOrganizeConfirm(null);
    onPushSnapshot();
    const current = workflowRef.current;
    const restored: WorkflowDocument = {
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => {
        const box = pending.previousBoxes.get(node.id);
        return box ? { ...node, box } : node;
      }),
    };
    setWorkflow(restored);
    fitCanvas(restored);
  }

  /** 确认条「保留」/10s 超时：关闭浮层，整理结果不变。 */
  function dismissOrganizeConfirm() { setOrganizeConfirm(null); }

  function setZoomPreset(zoom: number) { const rect = viewportRect(); if (!rect) return; zoomAroundPoint(zoom, rect.left + rect.width / 2, rect.top + rect.height / 2, 300); }
  function commitZoomInput() { const raw = zoomInputValue.trim().replace("%", ""); const parsed = Number(raw); if (!Number.isFinite(parsed) || parsed <= 0) { setZoomInputValue(`${Math.round(canvasZoom * 100)}%`); return; } setZoomPreset(Number(clamp(parsed / 100, CANVAS_MIN_ZOOM, CANVAS_MAX_ZOOM).toFixed(2))); }
  function resetCanvasViewport() { canvasZoomRef.current = 1; setCanvasZoom(1); setCanvasPanPosition(DEFAULT_CANVAS_PAN); }
  function restoreCanvasViewport() {
    const saved = readSavedViewport(workflow.projectId);
    if (!saved) { resetCanvasViewport(); return; }
    canvasZoomRef.current = saved.zoom;
    setCanvasZoom(saved.zoom);
    setCanvasPanPosition({ x: saved.panX, y: saved.panY });
  }

  // 整理确认条 10s 无操作默认「保留」（不阻塞）；新一次整理会重置计时。
  useEffect(() => {
    if (!organizeConfirm) return;
    const timer = window.setTimeout(() => setOrganizeConfirm(null), 10_000);
    return () => window.clearTimeout(timer);
  }, [organizeConfirm]);

  useEffect(() => {
    // rAF 合帧：触控板/滚轮高频事件逐条直写会强制同步布局；每帧只应用累计增量一次。
    const pending = { panX: 0, panY: 0, zoomFactor: 1, clientX: 0, clientY: 0, frame: 0 };
    function flushWheel() {
      pending.frame = 0;
      if (pending.zoomFactor !== 1) { const factor = pending.zoomFactor; pending.zoomFactor = 1; zoomFrame(canvasZoomRef.current * factor, pending.clientX, pending.clientY); }
      if (pending.panX !== 0 || pending.panY !== 0) { const dx = pending.panX; const dy = pending.panY; pending.panX = 0; pending.panY = 0; panFrame({ x: canvasPanRef.current.x + dx, y: canvasPanRef.current.y + dy }); }
    }
    // 挂 window 而非 viewport 元素：CanvasStage 随视图切换/HMR 卸载重挂后元素会换血，
    // 元素级监听器指向已销毁节点导致滚轮永久失灵；委托 + contains 判定对任意代际元素恒生效。
    function handleWheel(event: WheelEvent) {
      if (event.defaultPrevented) return;
      // 菜单/浮层（画布内 absolute 渲染，非 portal）内的滚轮属于其自身可滚列表，
      // 不平移画布、不 preventDefault（此前菜单开着滚轮滚的是画布）。
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("[data-menu], [role=\"menu\"], [data-node-local-composer], [data-quick-connect-panel]")) return;
      const viewport = canvasViewportRef.current;
      if (!viewport || !viewport.contains(event.target as Node)) return;
      event.preventDefault();
      cancelCanvasAnimation();
      // Figma 惯例：Ctrl/Cmd+滚轮（含触控板捏合）缩放；裸滚轮平移视口，Shift 把纵向滚转横向。
      // 缩放走连续比例（1.1^(−deltaY/100)）而非档位步进——触控板捏合的小 delta 产生小步长，
      // 滚轮一格 deltaY≈100 恰为 ×1.1，逐帧渐变是参照画布"流畅"感知的主要来源。
      if (event.ctrlKey || event.metaKey) {
        pending.zoomFactor *= Math.pow(1.1, -event.deltaY / 100);
        pending.clientX = event.clientX;
        pending.clientY = event.clientY;
      } else {
        pending.panX += event.shiftKey ? -event.deltaY : -event.deltaX;
        pending.panY += event.shiftKey ? 0 : -event.deltaY;
      }
      if (!pending.frame) pending.frame = window.requestAnimationFrame(flushWheel);
    }
    window.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      window.removeEventListener("wheel", handleWheel);
      if (pending.frame) window.cancelAnimationFrame(pending.frame);
    };
  }, []);

  return { canvasZoom, canvasPan, setCanvasZoom, zoomInputValue, setZoomInputValue, canvasRootRef, canvasGridRef, canvasViewportRef, miniMapSvgRef, miniMapMaskRef, canvasZoomRef, canvasPanRef, gridSnapRef, spacePressedRef, panMovedRef, miniMapDraggingRef, miniMapWidth, miniMapHeight, miniMapProjection, setCanvasPanPosition, panFrame, resetCanvasViewport, restoreCanvasViewport, cancelCanvasAnimation, handleMiniMapPointerDown, handleMiniMapPointerMove, handleMiniMapPointerUp, zoomAroundPoint, changeCanvasZoom, resetCanvasZoom, fitCanvas, organizeCanvas, organizeConfirm, restoreOrganizedLayout, dismissOrganizeConfirm, setZoomPreset, commitZoomInput };
}


function viewportKey(projectId: string) {
  return `zhiying.canvas.viewport.${projectId}`;
}

function readSavedViewport(projectId: string | undefined): { zoom: number; panX: number; panY: number } | null {
  if (!projectId) return null;
  try {
    const raw = window.localStorage.getItem(viewportKey(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { zoom?: unknown; panX?: unknown; panY?: unknown };
    if (typeof parsed.zoom !== "number" || typeof parsed.panX !== "number" || typeof parsed.panY !== "number") return null;
    return { zoom: parsed.zoom, panX: parsed.panX, panY: parsed.panY };
  } catch {
    return null;
  }
}

import { useCallback, type Dispatch, MutableRefObject, SetStateAction } from "react";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { isBlankCanvasEvent, isInteractiveElement, isRenderableNode } from "../canvas/canvas-utils";
import type { DragDraft, MarqueeDraft, MultiDragDraft, PanDraft, ResizeDraft } from "../canvas/canvas-types";

type Args = {
  workflow: WorkflowDocument;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setSelectedEdgeId: (value: null) => void;
  setMenuOpen: (value: boolean) => void;
  setConnectionDraft: (value: null) => void;
  setDragDraft: Dispatch<SetStateAction<DragDraft | null>>;
  setMultiDragDraft: Dispatch<SetStateAction<MultiDragDraft | null>>;
  setMarqueeDraft: Dispatch<SetStateAction<MarqueeDraft | null>>;
  setResizeDraft: Dispatch<SetStateAction<ResizeDraft | null>>;
  setPanDraft: Dispatch<SetStateAction<PanDraft | null>>;
  selectedNodeIds: Set<WorkflowNodeId>;
  setSelectedNodeIds: Dispatch<SetStateAction<Set<WorkflowNodeId>>>;
  canvasViewportRef: MutableRefObject<HTMLDivElement | null>;
  canvasPanRef: MutableRefObject<{ x: number; y: number }>;
  moveToolActive: boolean;
  suppressCanvasClickRef: MutableRefObject<boolean>;
  suppressNodeClickRef: MutableRefObject<boolean>;
  /** 参考拾取的目标节点（拾取中非空）：起手时不得抢选中，否则 composer 卸载、拾取态被清。 */
  referencePickNodeIdRef: MutableRefObject<WorkflowNodeId | null>;
  spacePressedRef: MutableRefObject<boolean>;
  panMovedRef: MutableRefObject<boolean>;
  cancelCanvasAnimation: () => void;
  /** I4：协作 viewer 只读角色下 Alt 复制禁用（沿用现有只读门——Alt 拖拽退化为普通拖拽）。 */
  readOnly?: boolean;
};

export function useCanvasInteractions({
  workflow, setSelectedNodeId, setSelectedEdgeId, setMenuOpen, setConnectionDraft,
  setDragDraft, setMultiDragDraft, setMarqueeDraft, setResizeDraft, setPanDraft, selectedNodeIds, setSelectedNodeIds, canvasViewportRef,
  canvasPanRef, moveToolActive, suppressCanvasClickRef, suppressNodeClickRef, spacePressedRef, panMovedRef, cancelCanvasAnimation,
  readOnly, referencePickNodeIdRef,
}: Args) {
  // 千节点性能 L0：onDragStart/onResizeStart 直通 WorkflowNodeCard 的 memo 比较，
  // useCallback 化（deps 只有 workflow/选中态/工具态与稳定 setter）。
  const startNodeDrag = useCallback((nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || isInteractiveElement(event.target)) return;
    // 参考拾取中按下别的节点：这次点击语义是「把它选为参考」，不是「换选中」。
    // 这里若照常改选中，composer 会随选中切换被卸载，拾取态一并清掉，后面的 click
    // 就只会走普通选中——参考永远加不上（master 上已复现的既有缺陷）。
    const pickTarget = referencePickNodeIdRef.current;
    if (pickTarget && nodeId !== pickTarget) return;
    // 协作 P2：锁定节点不可拖动（防误拖定稿；菜单里解锁）
    if (workflow.nodes.some((node) => node.id === nodeId && node.locked)) return;
    // 抓手工具 / 按住 Space：左键拖节点也交给画布平移（事件冒泡到 viewport 的 startCanvasPan）
    if ((moveToolActive || spacePressedRef.current) && event.pointerType === "mouse") return;
    // I4 Alt+拖拽复制：按下时 altKey 锁存进 draft（拖拽全程 copy 光标 + up 提交副本）；
    // 只读角色不置位（退化为普通拖拽）。
    const duplicate = event.altKey && !readOnly;
    // 多选拖动：按下的节点属于当前选择集且集合 >1 → 整组一起拖（Figma 惯例）
    if (selectedNodeIds.size > 1 && selectedNodeIds.has(nodeId)) {
      const startBoxes = workflow.nodes
        .filter((item) => selectedNodeIds.has(item.id) && isRenderableNode(item))
        .map((item) => ({ id: item.id, x: item.box.x, y: item.box.y }));
      if (startBoxes.length > 1) {
        setSelectedNodeId(nodeId); setSelectedEdgeId(null); setMenuOpen(false); setConnectionDraft(null);
        setMultiDragDraft({ nodeIds: startBoxes.map((box) => box.id), startClientX: event.clientX, startClientY: event.clientY, startBoxes, moved: false, duplicate });
        return;
      }
    }
    const node = workflow.nodes.find((item) => item.id === nodeId);
    if (!node || !isRenderableNode(node)) return;
    setSelectedNodeId(nodeId); setSelectedEdgeId(null); setMenuOpen(false); setConnectionDraft(null);
    setDragDraft({ nodeId, title: node.title, startClientX: event.clientX, startClientY: event.clientY, startX: node.box.x, startY: node.box.y, moved: false, duplicate });
  }, [workflow, selectedNodeIds, moveToolActive, spacePressedRef, readOnly, setSelectedNodeId, setSelectedEdgeId, setMenuOpen, setConnectionDraft, setDragDraft, setMultiDragDraft]);

  const startNodeResize = useCallback((nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    const node = workflow.nodes.find((item) => item.id === nodeId);
    if (!node || node.kind !== "text") return;
    event.preventDefault(); event.stopPropagation();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* noop */ }
    setSelectedNodeId(nodeId); setSelectedEdgeId(null); setConnectionDraft(null);
    setResizeDraft({ nodeId, title: node.title, startClientX: event.clientX, startClientY: event.clientY, startWidth: node.box.width, startHeight: node.box.height, moved: false });
  }, [workflow, setSelectedNodeId, setSelectedEdgeId, setConnectionDraft, setResizeDraft]);

  const startCanvasPan = useCallback((event: React.PointerEvent<HTMLElement>) => {
    // 抓手工具 / 按住 Space 下放宽命中：非交互元素（含节点卡片本体）皆可起平移
    const relaxedPan = (moveToolActive || spacePressedRef.current)
      && event.pointerType === "mouse" && event.button === 0 && !isInteractiveElement(event.target);
    if (!isBlankCanvasEvent(event) && !relaxedPan) return;
    const isMouseMiddlePan = event.pointerType === "mouse" && event.button === 1;
    // 空白处右键：按下即起平移；未过阈值松开仍走右键菜单（见 shouldOpenCanvasContextMenu），
    // 过了阈值则本次不弹菜单。节点上的右键不在此放宽（relaxedPan 只认左键）。
    const isMouseRightPan = event.pointerType === "mouse" && event.button === 2 && isBlankCanvasEvent(event);
    const isMouseSpacePan = event.pointerType === "mouse" && event.button === 0 && spacePressedRef.current;
    const isMouseMoveToolPan = event.pointerType === "mouse" && event.button === 0 && moveToolActive;
    const isTouchOrPenPan = event.pointerType !== "mouse" && event.button === 0;
    if (!isMouseMiddlePan && !isMouseRightPan && !isMouseSpacePan && !isMouseMoveToolPan && !isTouchOrPenPan || !canvasViewportRef.current) return;
    cancelCanvasAnimation(); event.preventDefault(); panMovedRef.current = false;
    // 抓手是纯导航：本次按下后的 click 不改选区（复用既有抑制机制，click 后即时复位）
    if (isMouseMoveToolPan) {
      suppressCanvasClickRef.current = true;
      suppressNodeClickRef.current = true;
      window.setTimeout(() => { suppressCanvasClickRef.current = false; suppressNodeClickRef.current = false; }, 0);
    }
    setPanDraft({ startClientX: event.clientX, startClientY: event.clientY, startPanX: canvasPanRef.current.x, startPanY: canvasPanRef.current.y, moved: false });
  }, [moveToolActive, canvasViewportRef, canvasPanRef, spacePressedRef, panMovedRef, suppressCanvasClickRef, suppressNodeClickRef, cancelCanvasAnimation, setPanDraft]);

  /** 组框整体拖动：直接以成员集合起多选拖拽。
   *  不能走 startNodeDrag(首个成员)——那要求选中态已含该集合，而选中态是异步 setState。 */
  const startGroupDrag = useCallback((nodeIds: WorkflowNodeId[], event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const startBoxes = workflow.nodes
      .filter((item) => nodeIds.includes(item.id) && isRenderableNode(item))
      .map((item) => ({ id: item.id, x: item.box.x, y: item.box.y }));
    if (!startBoxes.length) return;
    event.preventDefault(); event.stopPropagation();
    // 点组框 = 选中整组（多选工具条随选区出现）；拖动则整组移动。
    setSelectedNodeIds(new Set(nodeIds));
    setSelectedNodeId(startBoxes[0].id); setSelectedEdgeId(null); setMenuOpen(false); setConnectionDraft(null);
    setMultiDragDraft({ nodeIds: startBoxes.map((box) => box.id), startClientX: event.clientX, startClientY: event.clientY, startBoxes, moved: false, duplicate: event.altKey && !readOnly });
  }, [workflow, readOnly, setSelectedNodeId, setSelectedEdgeId, setMenuOpen, setConnectionDraft, setSelectedNodeIds, setMultiDragDraft]);

  // 框选：选择工具下鼠标左键按空白起选框（触控仍走平移；Shift 加选）
  const startMarquee = useCallback((event: React.PointerEvent<HTMLElement>, additive: boolean) => {
    if (!isBlankCanvasEvent(event) || event.pointerType !== "mouse" || event.button !== 0) return;
    if (moveToolActive || spacePressedRef.current) return;
    if (!canvasViewportRef.current) return;
    event.preventDefault();
    setMarqueeDraft({
      startClientX: event.clientX,
      startClientY: event.clientY,
      currentClientX: event.clientX,
      currentClientY: event.clientY,
      base: additive ? [...selectedNodeIds] : [],
      additive,
    });
  }, [moveToolActive, spacePressedRef, canvasViewportRef, selectedNodeIds, setMarqueeDraft]);

  return { startNodeDrag, startGroupDrag, startNodeResize, startCanvasPan, startMarquee };
}

/** 右键菜单放行判定：节点上的菜单行为不变；空白处若本次右键手势已发生平移，则不弹菜单。 */
export function shouldOpenCanvasContextMenu(isBlankCanvas: boolean, panMoved: boolean) {
  return !isBlankCanvas || !panMoved;
}

/** 双击判空的浮层豁免：Portal/浮层内容的事件沿 React 树冒泡到视口，
 *  isBlankCanvasEvent 的排除表不含它们——落在快连面板/堆叠画廊/参考拾取条
 *  上的双击不得唤出创建菜单。 */
export function isCanvasFloatingOverlayTarget(target: EventTarget | null) {
  return target instanceof Element && Boolean(
    target.closest("[data-quick-connect-panel],[data-pile-gallery],[data-reference-pick-banner]"),
  );
}

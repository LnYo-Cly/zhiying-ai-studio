import { useCallback, type MutableRefObject } from "react";
import { getWorkflowNode, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId, type WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { COMPOSER_SCREEN_HEIGHT, COMPOSER_VIEWPORT_GUTTER, getComposerScreenWidth } from "@/components/canvas/composer-geometry";

/** Compact Composer screen size (counter-scaled to stay constant on screen). */
const COMPOSER_GAP_WORLD = 8;

type Args = {
  canvasViewportRef: MutableRefObject<HTMLDivElement | null>;
  canvasZoomRef: MutableRefObject<number>;
  canvasPanRef: MutableRefObject<{ x: number; y: number }>;
  setCanvasPanPosition: (position: { x: number; y: number }) => void;
};

export function useCanvasNavigation({ canvasViewportRef, canvasZoomRef, canvasPanRef, setCanvasPanPosition }: Args) {
  // 千节点性能 L0：坐标换算只读 ref（事实源），useCallback 空 deps 即可终身稳定——
  // 这两个函数进 WorkflowNodeCard 的 memo 比较链（onPortPointerDown 等）。
  const getCanvasCenterPoint = useCallback((): WorkflowPoint => {
    const viewport = canvasViewportRef.current;
    if (!viewport) return { x: 520, y: 280 };
    const zoom = canvasZoomRef.current || 1;
    const pan = canvasPanRef.current;
    return { x: (viewport.clientWidth / 2 - pan.x) / zoom, y: (viewport.clientHeight / 2 - pan.y) / zoom };
  }, []);

  function scrollNodesIntoView(target: WorkflowDocument, nodeIds: Iterable<WorkflowNodeId>) {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;
    const boxes = [...nodeIds].map((nodeId) => getWorkflowNode(target, nodeId)).filter((node): node is WorkflowNode => Boolean(node)).map((node) => node.box);
    if (!boxes.length) return;
    const centerX = (Math.min(...boxes.map((box) => box.x)) + Math.max(...boxes.map((box) => box.x + box.width))) / 2;
    const centerY = (Math.min(...boxes.map((box) => box.y)) + Math.max(...boxes.map((box) => box.y + box.height))) / 2;
    const zoom = canvasZoomRef.current || 1;
    window.requestAnimationFrame(() => setCanvasPanPosition({ x: viewport.clientWidth / 2 - centerX * zoom, y: viewport.clientHeight / 2 - centerY * zoom }));
  }

  /**
   * CMP-00: Composer is 660×~260 screen-px under the node (scale 1/zoom).
   * Pan just enough so the panel + a bit of the node stay inside the viewport chrome.
   */
  function ensureComposerInView(node: WorkflowNode) {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;
    const zoom = canvasZoomRef.current || 1;
    const pan = canvasPanRef.current;
    const centerX = node.box.x + node.box.width / 2;
    const anchorY = node.box.y + node.box.height + COMPOSER_GAP_WORLD;
    const composerWidth = getComposerScreenWidth(viewport.clientWidth);
    const left = pan.x + centerX * zoom - composerWidth / 2;
    const top = pan.y + anchorY * zoom;
    const right = left + composerWidth;
    const bottom = top + COMPOSER_SCREEN_HEIGHT;
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    const padL = COMPOSER_VIEWPORT_GUTTER;
    const padR = COMPOSER_VIEWPORT_GUTTER;
    const padT = 72;
    const padB = 108;
    let dx = 0;
    let dy = 0;
    if (left < padL) dx += padL - left;
    if (right + dx > vw - padR) dx += vw - padR - (right + dx);
    if (top < padT) dy += padT - top;
    if (bottom + dy > vh - padB) dy += vh - padB - (bottom + dy);
    // also keep a sliver of the node card above the composer
    const nodeTop = pan.y + node.box.y * zoom + dy;
    if (nodeTop < padT) dy += padT - nodeTop;
    if (dx === 0 && dy === 0) return;
    window.requestAnimationFrame(() => setCanvasPanPosition({ x: pan.x + dx, y: pan.y + dy }));
  }

  const toCanvasPoint = useCallback((clientX: number, clientY: number): WorkflowPoint => {
    const viewport = canvasViewportRef.current;
    const rect = viewport?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    const zoom = canvasZoomRef.current || 1;
    const pan = canvasPanRef.current;
    return { x: (clientX - rect.left - pan.x) / zoom, y: (clientY - rect.top - pan.y) / zoom };
  }, []);

  return { getCanvasCenterPoint, scrollNodesIntoView, ensureComposerInView, toCanvasPoint };
}

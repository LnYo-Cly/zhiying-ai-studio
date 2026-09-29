import { useCallback, type MutableRefObject } from "react";
import { getWorkflowNode, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId, type WorkflowPoint } from "@/lib/zhiying/workflow-model";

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

  const toCanvasPoint = useCallback((clientX: number, clientY: number): WorkflowPoint => {
    const viewport = canvasViewportRef.current;
    const rect = viewport?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    const zoom = canvasZoomRef.current || 1;
    const pan = canvasPanRef.current;
    return { x: (clientX - rect.left - pan.x) / zoom, y: (clientY - rect.top - pan.y) / zoom };
  }, []);

  return { getCanvasCenterPoint, scrollNodesIntoView, toCanvasPoint };
}

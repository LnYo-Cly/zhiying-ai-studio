"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";

/** 头条显隐（对齐影策 keep/hide）：悬停节点即现，离开后 120ms 消失；
 *  指针滑入条体取消计时；拖拽中不渲染。 */
export function useNodeHeadbar(args: {
  nodeMap: Map<WorkflowNodeId, WorkflowNode>;
  dragging: boolean;
}): {
  toolbarNode: WorkflowNode | undefined;
  onHoverNode: (nodeId: WorkflowNodeId | null) => void;
  keepHeadBar: () => void;
  hideHeadBar: () => void;
} {
  const [toolbarNodeId, setToolbarNodeId] = useState<WorkflowNodeId | null>(null);
  const hideTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
  }, []);
  const keepHeadBar = useCallback(() => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);
  const showHeadBar = useCallback((nodeId: WorkflowNodeId) => {
    keepHeadBar();
    setToolbarNodeId(nodeId);
  }, [keepHeadBar]);
  const hideHeadBar = useCallback(() => {
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      setToolbarNodeId(null);
      hideTimer.current = null;
    }, 120);
  }, []);
  const onHoverNode = useCallback((nodeId: WorkflowNodeId | null) => {
    if (nodeId) showHeadBar(nodeId);
    else hideHeadBar();
  }, [showHeadBar, hideHeadBar]);
  const toolbarNode = !args.dragging && toolbarNodeId ? args.nodeMap.get(toolbarNodeId) : undefined;
  return { toolbarNode, onHoverNode, keepHeadBar, hideHeadBar };
}

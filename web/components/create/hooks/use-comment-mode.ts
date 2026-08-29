"use client";

import { useState, type MouseEvent as ReactMouseEvent } from "react";

/** 画布评论模式（P2）：开关 + 点画布锚点（画布坐标 + 当前选中节点）。 */
export function useCommentMode(toCanvasPoint: (clientX: number, clientY: number) => { x: number; y: number }, selectedNodeId: string | null, handleBackgroundClick: (event: ReactMouseEvent<HTMLElement>) => void) {
  const [commentMode, setCommentMode] = useState(false);
  const [pendingAnchor, setPendingAnchor] = useState<{ x: number; y: number; nodeId: string | null } | null>(null);
  const onStageBackgroundClick = (event: ReactMouseEvent<HTMLElement>) => {
    if (commentMode) {
      const point = toCanvasPoint(event.clientX, event.clientY);
      setPendingAnchor({ x: point.x, y: point.y, nodeId: selectedNodeId });
      return;
    }
    handleBackgroundClick(event);
  };
  return { commentMode, setCommentMode, pendingAnchor, setPendingAnchor, onStageBackgroundClick };
}

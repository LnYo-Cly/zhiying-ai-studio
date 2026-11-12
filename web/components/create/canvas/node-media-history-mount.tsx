"use client";

import { useEffect, useState } from "react";
import { NodeMediaHistoryDialog } from "./node-media-history-dialog";

/** 工具栏「历史版本」动作事件（node-media-toolbar-actions 派发，本组件按 nodeId 认领）。 */
export const NODE_MEDIA_HISTORY_OPEN_EVENT = "zhiying:node-media-history-open";

/**
 * K4 媒体节点版本历史挂载点：卡内只管开关，弹窗与数据在 NodeMediaHistoryDialog 内。
 * 无 projectId（本地草稿画布）时不挂载——历史来自项目内的 composer_submission。
 */
export function NodeMediaHistoryMount({ projectId, nodeId }: { projectId?: string; nodeId: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ nodeId?: string }>).detail;
      if (detail?.nodeId === nodeId) setOpen(true);
    };
    window.addEventListener(NODE_MEDIA_HISTORY_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(NODE_MEDIA_HISTORY_OPEN_EVENT, onOpen);
  }, [nodeId]);
  if (!projectId || !open) return null;
  return <NodeMediaHistoryDialog projectId={projectId} nodeId={nodeId} open onOpenChange={setOpen} />;
}

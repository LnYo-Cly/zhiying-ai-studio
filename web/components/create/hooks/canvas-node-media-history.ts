import type { Dispatch, SetStateAction } from "react";
import type { WorkflowDocument } from "@/lib/zhiying/workflow-model";
import { patchNodeMedia } from "./canvas-node-media-actions";

/**
 * K4「设为当前」写回通道：弹窗只派发事件，画布在 use-canvas-event-listeners 统一监听，
 * 复用既有 patchNodeMedia 写回形状（content.url/urls/assetIds）与撤销快照。历史不删。
 */
export const NODE_MEDIA_HISTORY_APPLY_EVENT = "zhiying:node-media-history-apply";

export type NodeMediaHistoryApplyDetail = {
  nodeId: string;
  modality: "image" | "video" | "audio";
  assetIds: string[];
  urls: string[];
};

export function applyNodeMediaHistoryItem(args: {
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  pushCanvasSnapshot: () => void;
  setBanner: (message: string) => void;
}) {
  const onApply = (event: Event) => {
    const detail = (event as CustomEvent<NodeMediaHistoryApplyDetail>).detail;
    if (!detail?.nodeId || !detail.urls?.length) return;
    args.pushCanvasSnapshot();
    args.setWorkflow((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => node.id === detail.nodeId
        ? patchNodeMedia(node, detail.modality, detail.urls[0], {
          assetIds: detail.assetIds,
          urls: detail.urls,
          status: "success",
        })
        : node),
    }));
    args.setBanner("已把该历史版本设为当前显示（原历史保留）。");
  };
  window.addEventListener(NODE_MEDIA_HISTORY_APPLY_EVENT, onApply);
  return () => window.removeEventListener(NODE_MEDIA_HISTORY_APPLY_EVENT, onApply);
}

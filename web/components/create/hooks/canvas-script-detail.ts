import type { Dispatch, SetStateAction } from "react";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";

/**
 * script 完整面板入口事件：卡上编辑器 v1 只覆盖「生成 + 镜行 CRUD +
 * 画面/时长行内改」，完整能力（剧本/资产/预审/批量）仍在详情抽屉的
 * ScriptPanel。双击 script 卡与卡上「完整编辑」键共用本事件打开抽屉。
 */
export const SCRIPT_DETAIL_OPEN_EVENT = "zhiying:script-detail-open";

export function dispatchScriptDetailOpen(nodeId: WorkflowNodeId) {
  window.dispatchEvent(new CustomEvent<{ nodeId: WorkflowNodeId }>(SCRIPT_DETAIL_OPEN_EVENT, {
    detail: { nodeId },
  }));
}

export function attachScriptDetailOpenListener(args: {
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setDetailNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
}) {
  const onOpen = (event: Event) => {
    const nodeId = (event as CustomEvent<{ nodeId?: WorkflowNodeId }>).detail?.nodeId;
    if (!nodeId) return;
    args.setSelectedNodeId(nodeId);
    args.setDetailNodeId(nodeId);
  };
  window.addEventListener(SCRIPT_DETAIL_OPEN_EVENT, onOpen);
  return () => window.removeEventListener(SCRIPT_DETAIL_OPEN_EVENT, onOpen);
}

import { Scissors, type LucideIcon } from "lucide-react";
import { isWorkflowNodeKind, type WorkflowNode, type WorkflowNodeId, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";

/**
 * G11 节点级 refine 动作注册表：按 node.kind 声明可扩展动作，
 * 动作 id 以 `refine:` 前缀派发（NODE_REFINE_EVENT），由 canvas-node-refine 监听执行。
 */
export const NODE_REFINE_EVENT = "zhiying:node-refine";

export type NodeRefineAction = {
  /** refine:* —— 监听侧按完整 id 分发 */
  id: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  /** 节点级可用性门禁（如必须有媒体内容）；缺省恒可用 */
  when?: (node: WorkflowNode) => boolean;
};

export const REFINE_PARSE_SHOTLIST = "refine:parse-shotlist";

const REGISTRY: Partial<Record<WorkflowNodeKind, NodeRefineAction[]>> = {
  video: [
    {
      id: REFINE_PARSE_SHOTLIST,
      label: "解析→分镜",
      hint: "用多模态模型按镜头切分本视频，产出分镜脚本节点",
      icon: Scissors,
      when: (node) => Boolean(node.content?.kind === "video" && node.content.videoUrl),
    },
  ],
};

export function refineActionsFor(node: WorkflowNode): NodeRefineAction[] {
  if (!isWorkflowNodeKind(node.kind)) return [];
  return (REGISTRY[node.kind] ?? []).filter((action) => action.when?.(node) ?? true);
}

export function dispatchNodeRefine(nodeId: WorkflowNodeId, actionId: string) {
  window.dispatchEvent(new CustomEvent(NODE_REFINE_EVENT, { detail: { nodeId, action: actionId } }));
}

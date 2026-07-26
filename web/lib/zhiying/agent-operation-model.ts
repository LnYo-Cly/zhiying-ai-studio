import type { WorkflowNodeId, WorkflowNodeKind } from "@/lib/zhiying/workflow-model";

/** Structural kinds align with workspace-ops; confirm kinds stay agent-only. */
export type AgentOperationKind =
  | "add-node"
  | "delete-node"
  | "move-node"
  | "reconnect-edge"
  | "update-node"
  | "upsert-worldbook-entry"
  | "replace-workspace"
  | "generate-video"
  | "charge-credits"
  | "delete-asset";

export type AgentPreviewStatus = "pending" | "applied" | "cancelled";

export interface AgentMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

export interface AgentOperation {
  id: string;
  kind: AgentOperationKind;
  title: string;
  summary: string;
  targetNodeId?: WorkflowNodeId;
  nodeKind?: Exclude<WorkflowNodeKind, "start" | "end">;
  payload?: Record<string, unknown>;
  confirmRequired: boolean;
}

export interface AgentOperationPreview {
  id: string;
  text: string;
  operations: AgentOperation[];
  status: AgentPreviewStatus;
  createdAt: string;
}

export function operationNeedsConfirmation(kind: AgentOperationKind) {
  return kind === "generate-video" || kind === "charge-credits" || kind === "delete-asset";
}

export function createAgentPreview(
  text: string,
  context: { selectedNodeId?: WorkflowNodeId | null; selectedNodeTitle?: string | null },
): AgentOperationPreview | null {
  const normalized = text.trim();
  if (!normalized) return null;
  const id = `agent_preview_${Date.now()}`;
  const target = context.selectedNodeTitle || "当前对象";
  let operation: AgentOperation;
  if (/生成|视频|候选/u.test(normalized)) {
    operation = {
      id: `${id}_generate`,
      kind: "generate-video",
      title: "生成视频候选",
      summary: `根据 ${target} 和当前显式引用生成候选。`,
      confirmRequired: true,
    };
  } else if (/删除节点|移除节点/u.test(normalized) && context.selectedNodeId) {
    operation = {
      id: `${id}_delete`,
      kind: "delete-node",
      title: `删除 ${target}`,
      summary: "删除节点并移除它的输入输出连线。",
      targetNodeId: context.selectedNodeId,
      confirmRequired: false,
    };
  } else if (/添加|新建|增加/u.test(normalized)) {
    const nodeKind = inferAgentNodeKind(normalized);
    operation = {
      id: `${id}_add`,
      kind: "add-node",
      title: `新增${agentNodeLabels[nodeKind]}节点`,
      summary: `在当前工作流中添加一个可编辑的${agentNodeLabels[nodeKind]}节点。`,
      nodeKind,
      confirmRequired: false,
    };
  } else if (context.selectedNodeId) {
    operation = {
      id: `${id}_update`,
      kind: "update-node",
      title: `整理 ${target}`,
      summary: "把当前节点标记为待处理，并保留现有资产和连线。",
      targetNodeId: context.selectedNodeId,
      payload: { status: "active" },
      confirmRequired: false,
    };
  } else {
    return null;
  }
  return { id, text: normalized, operations: [operation], status: "pending", createdAt: new Date().toISOString() };
}

export function createAgentSnapshot<T>(value: T) {
  return { id: `agent_snapshot_${Date.now()}`, value, createdAt: new Date().toISOString() };
}

const agentNodeLabels: Record<Exclude<WorkflowNodeKind, "start" | "end">, string> = {
  character: "角色",
  scene: "场景",
  director: "3D导演台",
  shot: "分镜",
  image: "图片",
  video: "视频",
  script: "脚本",
};

function inferAgentNodeKind(text: string): Exclude<WorkflowNodeKind, "start" | "end"> {
  if (/角色/u.test(text)) return "character";
  if (/场景|空间|地点/u.test(text)) return "scene";
  if (/3d|导演台|机位/u.test(text)) return "director";
  if (/图片|参考图|图像/u.test(text)) return "image";
  if (/视频|候选/u.test(text)) return "video";
  if (/脚本|台词|文本/u.test(text)) return "script";
  return "shot";
}

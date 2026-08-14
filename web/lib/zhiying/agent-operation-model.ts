import type { WorkflowNodeId, WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import type { AgentGenerationIntent, WorkspaceOpsPreview } from "@/lib/zhiying/studio-agent/types";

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

/**
 * Local deterministic canvas ops, no round trip.
 *
 * `explicitOnly` drops the generic "tidy the selected node" fallback. Without it, every
 * free-form message with a node selected resolves to an update-node op and never reaches
 * the backend Root Agent — so callers that want the agent must pass it.
 */
export function createAgentPreview(
  text: string,
  context: {
    selectedNodeId?: WorkflowNodeId | null;
    selectedNodeTitle?: string | null;
    explicitOnly?: boolean;
  },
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
  } else if (context.selectedNodeId && !context.explicitOnly) {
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
  text: "文本",
  audio: "音频",
  "smart-clip": "智能剪辑",
  "frame-analysis": "逐帧拉片",
};

export function inferAgentNodeKind(text: string): Exclude<WorkflowNodeKind, "start" | "end"> {
  if (/角色/u.test(text)) return "character";
  if (/场景|空间|地点/u.test(text)) return "scene";
  if (/3d|导演台|机位/u.test(text)) return "director";
  if (/图片|参考图|图像/u.test(text)) return "image";
  if (/视频|候选/u.test(text)) return "video";
  if (/脚本|台词|文本/u.test(text)) return "script";
  return "shot";
}

/**
 * Map backend `workspace_propose_ops` batches into AgentPanel preview cards.
 * Generation intents are not canvas ops — the host already queued those, so they
 * arrive separately as `generationTasks` and are ignored here.
 */
export function previewFromBackendWorkspaceOps(
  previews: WorkspaceOpsPreview[],
  text: string,
): AgentOperationPreview | null {
  const operations: AgentOperation[] = [];
  for (const batch of previews) {
    const ops = Array.isArray(batch.ops) ? batch.ops : [];
    for (const raw of ops) {
      if (!raw || typeof raw !== "object") continue;
      const op = raw as Record<string, unknown>;
      const kindRaw = String(op.kind || "");
      const id = `be_op_${batch.previewId || Date.now()}_${operations.length}`;
      if (kindRaw === "add-node") {
        const nodeKind = resolveBackendNodeKind(op, batch.summary);
        const proposedTitle = trimmed(op.title);
        operations.push({
          id,
          kind: "add-node",
          title: proposedTitle || `新增${agentNodeLabels[nodeKind]}`,
          summary: String(op.detail || batch.summary || "后端 Agent 提议新增节点"),
          nodeKind,
          // `title` is what apply writes onto the node, so the card cannot promise a name
          // the canvas then ignores. Only set it when the agent actually proposed one.
          payload: {
            ...(isRecord(op.config) ? op.config : {}),
            ...(proposedTitle ? { title: proposedTitle } : {}),
          },
          confirmRequired: false,
        });
      } else if (kindRaw === "delete-node" && op.nodeId) {
        operations.push({
          id,
          kind: "delete-node",
          title: "删除节点",
          summary: String(op.detail || batch.summary || "后端 Agent 提议删除节点"),
          targetNodeId: String(op.nodeId) as WorkflowNodeId,
          confirmRequired: false,
        });
      } else if (kindRaw === "update-node" && op.nodeId) {
        const proposedTitle = trimmed(op.title);
        const proposedDetail = trimmed(op.detail);
        operations.push({
          id,
          kind: "update-node",
          title: proposedTitle ? `更新 ${proposedTitle}` : "更新节点",
          summary: String(proposedDetail || batch.summary || "后端 Agent 提议更新节点"),
          targetNodeId: String(op.nodeId) as WorkflowNodeId,
          payload: {
            status: "active",
            ...(isRecord(op.config) ? op.config : {}),
            ...(proposedTitle ? { title: proposedTitle } : {}),
            ...(proposedDetail ? { summary: proposedDetail } : {}),
          },
          confirmRequired: false,
        });
      } else if (kindRaw === "generate-video") {
        operations.push({
          id,
          kind: "generate-video",
          title: "生成任务",
          summary: String(op.prompt || op.detail || batch.summary || "后端提议生成"),
          confirmRequired: true,
          payload: op,
        });
      }
    }
  }
  if (!operations.length) return null;
  return {
    id: `be_preview_${Date.now()}`,
    text,
    operations,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
}

/**
 * Agent-proposed generations, as confirm-required operations. Applying one calls the backend
 * confirm endpoint; `payload.generationPreviewId` is what identifies it there.
 */
export function operationsFromGenerationIntents(intents: AgentGenerationIntent[]): AgentOperation[] {
  return intents.map((intent) => ({
    id: `be_gen_${intent.previewId}`,
    kind: "generate-video" as const,
    title: `生成${intent.modality === "image" ? "图片" : "视频"}`,
    summary: [intent.prompt, intent.modelId, intent.aspectRatio].filter(Boolean).join(" · ")
      || "后端 Agent 提议发起一次生成",
    payload: { generationPreviewId: intent.previewId, modelId: intent.modelId, prompt: intent.prompt },
    confirmRequired: true,
  }));
}

const workspaceNodeKinds = new Set<string>(Object.keys(agentNodeLabels));

function trimmed(value: unknown): string | undefined {
  const text = typeof value === "string" ? value.trim() : "";
  return text ? text : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The backend emits canonical English kinds ("character", "scene", ...) that already match
 * WorkflowNodeKind. Trust those; the Chinese text heuristic is only a fallback for ops that
 * omit the field — it would otherwise map every English kind to the default "shot".
 */
function resolveBackendNodeKind(
  op: Record<string, unknown>,
  batchSummary: unknown,
): Exclude<WorkflowNodeKind, "start" | "end"> {
  const declared = trimmed(op.nodeKind)?.toLowerCase();
  if (declared && workspaceNodeKinds.has(declared)) {
    return declared as Exclude<WorkflowNodeKind, "start" | "end">;
  }
  // Feed every signal to the heuristic: an unrecognised nodeKind must not shadow the title,
  // but a Chinese one ("角色卡") is itself the best hint available.
  return inferAgentNodeKind([op.nodeKind, op.title, batchSummary].filter(Boolean).join(" "));
}

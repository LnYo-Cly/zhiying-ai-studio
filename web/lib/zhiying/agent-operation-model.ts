import type { WorkflowNodeId, WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { NODE_CAPABILITIES } from "./node-capability-registry";
import type { WorkspaceSnapshot } from "./workspace-ops";
import type { AgentApproval, AgentMessagePart } from "@/lib/zhiying/studio-agent/types";

/**
 * timeline.* 词表（对话式剪辑）：kind 词汇的唯一来源。
 * payload 字段约定见 agent-timeline-ops.ts 头注释；后端校验在 StudioWorkspaceOps。
 */
export const TIMELINE_AGENT_OP_KINDS = [
  "timeline.split",
  "timeline.trim",
  "timeline.removeClips",
  "timeline.moveClip",
  "timeline.duplicateClips",
  "timeline.updateClip",
  "timeline.addCaption",
  "timeline.setTrackFlag",
] as const;

export type TimelineAgentOpKind = (typeof TIMELINE_AGENT_OP_KINDS)[number];

export function isTimelineAgentOpKind(kind: string): kind is TimelineAgentOpKind {
  return (TIMELINE_AGENT_OP_KINDS as readonly string[]).includes(kind);
}

const TIMELINE_OP_TITLES: Record<TimelineAgentOpKind, string> = {
  "timeline.split": "时间线·劈切",
  "timeline.trim": "时间线·修剪",
  "timeline.removeClips": "时间线·删除片段",
  "timeline.moveClip": "时间线·移动片段",
  "timeline.duplicateClips": "时间线·复制片段",
  "timeline.updateClip": "时间线·更新片段",
  "timeline.addCaption": "时间线·加字幕",
  "timeline.setTrackFlag": "时间线·轨道设置",
};

/** Structural kinds align with workspace-ops; confirm kinds stay agent-only. */
export type AgentOperationKind =
  | "add-node"
  | "delete-node"
  | "move-node"
  | "connect-nodes"
  | "select-nodes"
  | "reconnect-edge"
  | "update-node"
  | "upsert-worldbook-entry"
  | "replace-workspace"
  | "generate-video"
  | "charge-credits"
  | "delete-asset"
  | TimelineAgentOpKind;

export type AgentPreviewStatus = "pending" | "applied" | "cancelled";

export interface AgentMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** 契约 §10.1 parts（assistant 消息）；user 消息只有 text。 */
  parts?: AgentMessagePart[];
  /** assistant 消息每回合 token 用量（Context 用量环）。 */
  tokenInput?: number | null;
  /** 输出、缓存读写、本回合实际扣费（Y3-PR1）；null = 未测量/未扣费。 */
  tokenOutput?: number | null;
  cacheReadTokens?: number | null;
  cacheCreationTokens?: number | null;
  reasoningTokens?: number | null;
  creditsCharged?: number | null;
  /** run 失败/调用失败时的结构化错误（UI 错误卡 + 重试）。 */
  error?: { code: string; message: string } | null;
  /** 非错误的温和警示（UI 渲染为 amber Badge），如部分操作被跳过。 */
  warning?: string;
  /**
   * W2c 消息级回滚快照：该消息对应操作应用前后的工作区快照。
   * callId 是持久锚点（服务端 tool part 的 callId），供刷新后回挂。
   */
  snapshot?: { callId?: string; before: WorkspaceSnapshot; after: WorkspaceSnapshot };
}

export interface AgentOperation {
  id: string;
  kind: AgentOperationKind;
  title: string;
  summary: string;
  targetNodeId?: WorkflowNodeId;
  /** connect-nodes：连线两端；select-nodes：复用 targetNodeId。 */
  sourceNodeId?: WorkflowNodeId;
  /** W2b：显式名称提示——id 未命中时进名称级消解（模型常只给名字不给 id）。 */
  targetNodeName?: string;
  sourceNodeName?: string;
  nodeKind?: WorkflowNodeKind;
  payload?: Record<string, unknown>;
  confirmRequired: boolean;
}

export interface AgentOperationPreview {
  id: string;
  text: string;
  operations: AgentOperation[];
  status: AgentPreviewStatus;
  createdAt: string;
  /** Durable APPROVAL wait backing this card (H3): approve/reject delivers into it. */
  waitId?: string;
  /** W2c：审批对应的 tool callId——应用后快照按它落盘，刷新后按消息 parts 回挂。 */
  callId?: string;
  toolName?: string;
}

export function operationNeedsConfirmation(kind: AgentOperationKind) {
  return kind === "generate-video" || kind === "charge-credits" || kind === "delete-asset";
}

export function createAgentSnapshot<T>(value: T) {
  return { id: `agent_snapshot_${Date.now()}`, value, createdAt: new Date().toISOString() };
}

// Agent 词汇表 = 白名单 kind（dec_06BF…）：shot/frame-analysis 已退役，
// 后端再提这两个 kind 走启发式降级，不会落成 active 节点。
const agentNodeLabels: Record<WorkflowNodeKind, string> = {
  character: "角色",
  scene: "场景",
  director: "导演台",
  image: "图片",
  video: "视频",
  script: "脚本",
  text: "文本",
  audio: "音频",
  "smart-clip": "智能剪辑",
  drawing: "绘图",
  frame: "背板",
  markdown: "Markdown",
  svg: "SVG",
  html: "HTML",
  panorama: "全景",
  compare: "对比",
  chart: "图表",
  colorgrade: "调色",
  "media-conversion": "转换",
  "batch-table": "批量创作表",
  skill: "技能",
  config: "生成配置",
  "art-critique": "审美批改",
};

export function inferAgentNodeKind(text: string): WorkflowNodeKind {
  if (/角色/u.test(text)) return "character";
  if (/场景|空间|地点/u.test(text)) return "scene";
  if (/3d|导演台|机位/u.test(text)) return "director";
  if (/图片|参考图|图像/u.test(text)) return "image";
  if (/视频|候选/u.test(text)) return "video";
  // 分镜语义已并入脚本节点：shot/storyboard/分镜/镜头 一律落 script。
  if (/shot|storyboard|分镜|镜头|脚本|台词|文本/u.test(text)) return "script";
  return "text";
}

type BackendOpParseInput = {
  id: string;
  op: Record<string, unknown>;
  batchSummary: unknown;
  /** 归一化后的 kind 键（剥 -/_/空格 + 小写）；timeline 条目用它回填精确 kind。 */
  kindKey: string;
};

/**
 * 后端 op 声明式解析注册表：每个条目 = kindKey 匹配器 + builder。
 * 模型侧 kind 用词不固定（实测 add 短形 / addEdge 驼峰），kindKey 已剥 -/_/空格+小写；
 * builder 返回 null = 该 op 缺要素，干净跳过。新 kind 进表即扩展，不再叠 if/else。
 */
const BACKEND_OP_PARSERS: ReadonlyArray<{
  match: (kindKey: string) => boolean;
  build: (input: BackendOpParseInput) => AgentOperation | null;
}> = [
  {
    match: (k) => /^(add|addnode)$/.test(k),
    build: ({ id, op, batchSummary }) => {
      const nodeKind = resolveBackendNodeKind(op, batchSummary);
      const proposedTitle = trimmed(op.title);
      return {
        id,
        kind: "add-node",
        title: proposedTitle || `新增${agentNodeLabels[nodeKind]}`,
        summary: String(op.detail || batchSummary || "后端 Agent 提议新增节点"),
        nodeKind,
        // `title` is what apply writes onto the node, so the card cannot promise a name
        // the canvas then ignores. Only set it when the agent actually proposed one.
        payload: {
          ...(isRecord(op.config) ? op.config : {}),
          ...(proposedTitle ? { title: proposedTitle } : {}),
        },
        confirmRequired: false,
      };
    },
  },
  {
    match: (k) => /^(delete|remove|deletenode|removenode)$/.test(k),
    build: ({ id, op, batchSummary }) => {
      const nodeId = firstId(op, ["nodeId", "targetNodeId"]);
      const nodeName = firstId(op, ["nodeName", "nodeLabel"]);
      if (!nodeId && !nodeName) return null;
      return {
        id,
        kind: "delete-node",
        title: "删除节点",
        summary: String(op.detail || batchSummary || "后端 Agent 提议删除节点"),
        targetNodeId: nodeId as WorkflowNodeId | undefined,
        targetNodeName: nodeName,
        confirmRequired: false,
      };
    },
  },
  {
    match: (k) => /^(update|modify|updatenode|modifynode)$/.test(k),
    build: ({ id, op, batchSummary }) => {
      const nodeId = firstId(op, ["nodeId", "targetNodeId"]);
      const nodeName = firstId(op, ["nodeName", "nodeLabel"]);
      if (!nodeId && !nodeName) return null;
      const proposedTitle = trimmed(op.title);
      const proposedDetail = trimmed(op.detail);
      return {
        id,
        kind: "update-node",
        title: proposedTitle ? `更新 ${proposedTitle}` : "更新节点",
        summary: String(proposedDetail || batchSummary || "后端 Agent 提议更新节点"),
        targetNodeId: nodeId as WorkflowNodeId | undefined,
        targetNodeName: nodeName,
        payload: {
          status: "active",
          ...(isRecord(op.config) ? op.config : {}),
          ...(proposedTitle ? { title: proposedTitle } : {}),
          ...(proposedDetail ? { summary: proposedDetail } : {}),
        },
        confirmRequired: false,
      };
    },
  },
  {
    match: (k) => /^(connect|link|connectnodes?|connectedges?|linknodes?|addedge|addedges|createedge|edges?)$/.test(k),
    build: ({ id, op, batchSummary }) => {
      const sourceNodeId = firstId(op, ["sourceNodeId", "source", "from"]);
      const targetNodeId = firstId(op, ["targetNodeId", "target", "to"]);
      const sourceNodeName = firstId(op, ["sourceName", "sourceLabel"]);
      const targetNodeName = firstId(op, ["targetName", "targetLabel"]);
      if ((!sourceNodeId && !sourceNodeName) || (!targetNodeId && !targetNodeName)) return null;
      return {
        id,
        kind: "connect-nodes",
        title: "连接节点",
        summary: String(op.detail || batchSummary || "后端 Agent 提议连接两个节点"),
        sourceNodeId: sourceNodeId as WorkflowNodeId | undefined,
        targetNodeId: targetNodeId as WorkflowNodeId | undefined,
        sourceNodeName,
        targetNodeName,
        confirmRequired: false,
      };
    },
  },
  {
    match: (k) => /^(select|focus|selectnodes?|focusnodes?)$/.test(k),
    build: ({ id, op, batchSummary }) => {
      const nodeIds = selectNodeIds(op);
      if (!nodeIds.length) return null;
      return {
        id,
        kind: "select-nodes",
        title: nodeIds.length > 1 ? `选中 ${nodeIds.length} 个节点` : "选中节点",
        summary: String(op.detail || batchSummary || "后端 Agent 提议在画布上选中节点"),
        targetNodeId: nodeIds[0],
        payload: { nodeIds },
        confirmRequired: false,
      };
    },
  },
  {
    match: (k) => /^(upsertworldbookentry|worldbookentry|addworldbookentry|updateworldbookentry)$/.test(k),
    build: ({ id, op, batchSummary }) => {
      const entry = isRecord(op.entry) ? op.entry : op;
      const title = trimmed(entry.title);
      if (!title) return null;
      return {
        id,
        kind: "upsert-worldbook-entry",
        title: `世界书·${title}`,
        summary: String(trimmed(entry.summary) || batchSummary || "后端 Agent 提议写入世界书条目"),
        payload: { entry },
        confirmRequired: false,
      };
    },
  },
  {
    match: (k) => /^generatevideo$/.test(k),
    build: ({ id, op, batchSummary }) => ({
      id,
      kind: "generate-video",
      title: "生成任务",
      summary: String(op.prompt || op.detail || batchSummary || "后端提议生成"),
      confirmRequired: true,
      payload: op,
    }),
  },
  {
    // timeline.*：payload 透传原始 op（canonical 字段在顶层），nodeId 定位目标 smart-clip 节点。
    match: (k) => isTimelineAgentOpKind(k),
    build: ({ id, op, batchSummary, kindKey }) => {
      const nodeId = firstId(op, ["nodeId", "targetNodeId"]);
      const nodeName = firstId(op, ["nodeName", "nodeLabel"]);
      if (!nodeId && !nodeName) return null;
      return {
        id,
        kind: kindKey as TimelineAgentOpKind,
        title: TIMELINE_OP_TITLES[kindKey as TimelineAgentOpKind],
        summary: String(op.detail || batchSummary || "后端 Agent 提议时间线编辑"),
        targetNodeId: nodeId as WorkflowNodeId | undefined,
        targetNodeName: nodeName,
        payload: op,
        confirmRequired: false,
      };
    },
  },
];

/**
 * Map backend `workspace_propose_ops` batches into AgentPanel preview cards.
 * Generation intents are not canvas ops — the host already queued those, so they
 * arrive separately as `generationTasks` and are ignored here.
 */
export function previewFromBackendWorkspaceOps(
  previews: Array<{ previewId?: string; summary?: string; ops?: unknown[] }>,
  text: string,
): AgentOperationPreview | null {
  const operations: AgentOperation[] = [];
  for (const batch of previews) {
    const ops = Array.isArray(batch.ops) ? batch.ops : [];
    for (const raw of ops) {
      if (!raw || typeof raw !== "object") continue;
      const op = raw as Record<string, unknown>;
      const kindKey = String(op.kind || "").toLowerCase().replace(/[-_\s]/g, "");
      const parser = BACKEND_OP_PARSERS.find((entry) => entry.match(kindKey));
      const built = parser?.build({
        id: `be_op_${batch.previewId || Date.now()}_${operations.length}`,
        op,
        batchSummary: batch.summary,
        kindKey,
      });
      if (built) operations.push(built);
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
 * One durable APPROVAL wait → the approval card. `workspace_propose_ops` maps its
 * `ops` through the canvas-op table; `request_generation` renders as a single
 * confirm-required generation op; unknown gated tools fall back to a generic
 * display-only op so the card never silently disappears.
 */
export function previewFromApproval(approval: AgentApproval): AgentOperationPreview | null {
  const args = approval.arguments ?? {};
  const base = {
    id: `approval_${approval.waitId}`,
    waitId: approval.waitId,
    callId: approval.callId,
    toolName: approval.toolName,
    status: "pending" as const,
    createdAt: approval.createdAtEpochMs
      ? new Date(approval.createdAtEpochMs).toISOString() : new Date().toISOString(),
  };
  if (approval.toolName === "workspace_propose_ops") {
    const preview = previewFromBackendWorkspaceOps(
      [{ previewId: approval.waitId, summary: typeof args.summary === "string" ? args.summary : undefined, ops: Array.isArray(args.ops) ? args.ops : [] }],
      typeof args.summary === "string" ? args.summary : "",
    );
    return preview == null ? null : { ...preview, ...base };
  }
  if (approval.toolName === "request_generation") {
    const modality = typeof args.modality === "string" ? args.modality : "video";
    return {
      ...base,
      text: typeof args.prompt === "string" ? args.prompt : "",
      operations: [{
        id: `approval_op_${approval.waitId}`,
        kind: "generate-video",
        title: `生成${modality === "image" ? "图片" : "视频"}`,
        summary: [args.prompt, args.modelId, args.aspectRatio]
            .filter((v): v is string => typeof v === "string" && v.length > 0).join(" · ")
          || "后端 Agent 提议发起一次生成",
        payload: { ...args },
        confirmRequired: true,
      }],
    };
  }
  return {
    ...base,
    text: approval.toolName ?? "",
    operations: [{
      id: `approval_op_${approval.waitId}`,
      kind: "select-nodes",
      title: approval.toolName ?? "工具调用",
      summary: "Agent 请求执行一项需要审批的操作。",
      confirmRequired: true,
    }],
  };
}

// Agent 声明的 nodeKind 只认可建 kind（注册表 creatable=true；dec_06BF…/H）；
// 退役/非可建/陌生词落入下面的启发式。
const workspaceNodeKinds = new Set<string>(
  (Object.keys(NODE_CAPABILITIES) as WorkflowNodeKind[]).filter((kind) => NODE_CAPABILITIES[kind].creatable),
);

/** Agent add-node 可建 kind 集合 = 注册表 creatable 集合（能说的就能建）。 */
export function agentNodeKinds(): readonly WorkflowNodeKind[] {
  return [...workspaceNodeKinds] as WorkflowNodeKind[];
}

function firstId(op: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = trimmed(op[key]);
    if (value) return value;
  }
  return undefined;
}

/** select-nodes 接受 nodeIds[] 或单 nodeId/nodeIds/nodeName 字符串——条目是 ref，消解层按 id→名称→上下文降级。 */
function selectNodeIds(op: Record<string, unknown>): WorkflowNodeId[] {
  if (Array.isArray(op.nodeIds)) {
    return op.nodeIds.map((value) => trimmed(value)).filter((value): value is string => Boolean(value)) as WorkflowNodeId[];
  }
  const single = firstId(op, ["nodeId", "nodeIds", "targetNodeId", "nodeName"]);
  return single ? [single as WorkflowNodeId] : [];
}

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
 * omit the field or declare a retired kind — unmatched text degrades to "text".
 */
function resolveBackendNodeKind(
  op: Record<string, unknown>,
  batchSummary: unknown,
): WorkflowNodeKind {
  const declared = trimmed(op.nodeKind)?.toLowerCase();
  if (declared && workspaceNodeKinds.has(declared)) {
    return declared as WorkflowNodeKind;
  }
  // Feed every signal to the heuristic: an unrecognised nodeKind must not shadow the title,
  // but a Chinese one ("角色卡") is itself the best hint available.
  return inferAgentNodeKind([op.nodeKind, op.title, batchSummary].filter(Boolean).join(" "));
}

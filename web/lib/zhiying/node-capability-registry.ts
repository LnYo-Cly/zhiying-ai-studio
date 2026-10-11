import { isWorkflowNodeKind, WORKFLOW_NODE_KINDS, type WorkflowDocument, type WorkflowEdge, type WorkflowNode, type WorkflowNodeId, type WorkflowNodeKind } from "./workflow-types";

/**
 * 节点能力注册表（task_f345e6d5494b23c578cef775b1，dec_06BF… 之后唯一真源）：
 * 每个 kind 声明产出什么资源、接受什么资源、输入上限、生成模式、composer 归属
 * 与是否可建。端口显示、连线合法性、可建菜单、快连选项、agent add-node 词汇表
 * 全部从本表派生——同一能力只允许这一个实现，调用方不再各自判断。
 *
 * 退役 kind（shot/frame-analysis）不在表内：nodeCapability 对它们返回 null，
 * 各派生面据此拒绝连线/端口，旧文档边照常渲染并被标为无效。
 *
 * 资源语义约定（取值映射依据现有消费面，不改产品语义）：
 * - text/image/video/audio：与 composer 引用模态一致（composer-reference-utils）。
 * - character/scene 产出 "image"：其锚定物（封面/参考图）喂给下游作视觉参考；
 *   同时接受 "image" 入边——canvas-quick-asset 的「设定图→锚点 reference」回连
 *   是现存业务流，不能随注册表断掉。
 * - director 产出 "image"：3D-BOX 的下游产出是物化参考帧/截图（capture-promote
 *   的 director→image result 边为证），3D 场景本身是内部状态不是产出资源。
 * - smart-clip 产出 "timeline"（成片时间线），video 兼收它保留成片回流路径。
 * - 影策对齐的三条拒绝（canvas-connection-policy）：image 不收 video（视频 URL
 *   进 reference 槽只会延迟到 provider 报错）；audio 不收 image/video（voice 槽
 *   喂图文资产无意义，克隆走 parameters.audio.referenceAssetId）；text 不收
 *   audio（转写是资产面板直调，不走边）。audio 收 audio（参考音频，voice 槽）。
 */

export type NodeResourceKind = "text" | "image" | "video" | "audio" | "timeline" | "scene3d";

export interface NodeCapability {
  produces: NodeResourceKind | null;
  accepts: readonly NodeResourceKind[];
  /** 0 = 不接受输入；Infinity 不允许，给出具体上限。 */
  maxInputs: number;
  generationMode: "text" | "image" | "video" | "audio" | "task" | null;
  composer: "media" | "task" | null;
  creatable: boolean;
}

export const NODE_CAPABILITIES: Record<WorkflowNodeKind, NodeCapability> = {
  text: {
    produces: "text",
    accepts: ["text", "image", "video"],
    maxInputs: 4,
    generationMode: "text",
    composer: "media",
    creatable: true,
  },
  image: {
    produces: "image",
    accepts: ["text", "image"],
    maxInputs: 8,
    generationMode: "image",
    composer: "media",
    creatable: true,
  },
  video: {
    produces: "video",
    accepts: ["text", "image", "video", "audio", "timeline"],
    maxInputs: 8,
    generationMode: "video",
    composer: "media",
    creatable: true,
  },
  audio: {
    produces: "audio",
    accepts: ["text", "audio"],
    maxInputs: 4,
    generationMode: "audio",
    composer: "media",
    creatable: true,
  },
  script: {
    produces: "text",
    accepts: ["text", "image"],
    maxInputs: 8,
    generationMode: "text",
    composer: null,
    creatable: true,
  },
  character: {
    produces: "image",
    accepts: ["image", "text"],
    maxInputs: 8,
    generationMode: null,
    composer: null,
    creatable: false,
  },
  scene: {
    produces: "image",
    accepts: ["image", "text"],
    maxInputs: 8,
    generationMode: null,
    composer: null,
    creatable: false,
  },
  director: {
    produces: "image",
    accepts: ["image", "text"],
    maxInputs: 8,
    generationMode: "task",
    composer: "task",
    creatable: true,
  },
  "smart-clip": {
    produces: "timeline",
    accepts: ["video", "audio", "image", "text"],
    maxInputs: 50,
    generationMode: "task",
    composer: "task",
    creatable: true,
  },
  // ---- 影策对齐新增（canvas-shared-foundation 规格 §2，逐行照表）----
  // generationMode 全 null：新类型自身不发起模型生成；
  // batch-table/config 的任务提交走各自批次实现，不经 generationMode 通道。
  drawing: {
    produces: "image",
    accepts: ["text", "image"],
    maxInputs: 4,
    generationMode: null,
    composer: null,
    creatable: true,
  },
  // frame 是容器不是素材：不产出、不接受连线输入、不参与生成输入计数。
  frame: {
    produces: null,
    accepts: [],
    maxInputs: 0,
    generationMode: null,
    composer: null,
    creatable: true,
  },
  markdown: {
    produces: "text",
    accepts: ["text"],
    maxInputs: 4,
    generationMode: null,
    composer: null,
    creatable: true,
  },
  svg: {
    produces: "text",
    accepts: ["text"],
    maxInputs: 4,
    generationMode: null,
    composer: null,
    creatable: true,
  },
  html: {
    produces: "text",
    accepts: ["text"],
    maxInputs: 4,
    generationMode: null,
    composer: null,
    creatable: true,
  },
  // panorama/compare/chart/art-critique 为查看/分析型：消费输入，不产出可引用素材。
  panorama: {
    produces: null,
    accepts: ["image"],
    maxInputs: 2,
    generationMode: null,
    composer: null,
    creatable: true,
  },
  compare: {
    produces: null,
    accepts: ["image"],
    maxInputs: 2,
    generationMode: null,
    composer: null,
    creatable: true,
  },
  chart: {
    produces: null,
    accepts: ["text"],
    maxInputs: 2,
    generationMode: null,
    composer: null,
    creatable: true,
  },
  // colorgrade 必须产出 image：下游要真实引用调色结果。
  colorgrade: {
    produces: "image",
    accepts: ["image"],
    maxInputs: 1,
    generationMode: null,
    composer: null,
    creatable: true,
  },
  // 参考实现里产出可为 image 或 video；契约层先声明 image，
  // 产出 video 的情形由该批次在自身实现里处理并在契约文档标注。
  "media-conversion": {
    produces: "image",
    accepts: ["image", "video"],
    maxInputs: 1,
    generationMode: null,
    composer: null,
    creatable: true,
  },
  "batch-table": {
    produces: null,
    accepts: ["text", "image"],
    maxInputs: 8,
    generationMode: null,
    composer: null,
    creatable: true,
  },
  // skill 现版本无创建入口（与影策一致：其技能库同样只绑会话 chips，不建节点），
  // 不是菜单/快连/Agent 可建项；存量节点仍渲染、可连线，快照经引用摘要进提示词。
  skill: {
    produces: "text",
    accepts: ["text"],
    maxInputs: 4,
    generationMode: null,
    composer: null,
    creatable: false,
  },
  config: {
    produces: null,
    accepts: ["text", "image", "video", "audio"],
    maxInputs: 8,
    generationMode: null,
    composer: null,
    creatable: true,
  },
  // 审美批改需要视觉分析服务链路，本轮未接入：保持不可建，避免菜单里出现
  // 「可建但渲染不到」的死类型（独立评审 B1）。能力接入后连同叶子一起放开。
  "art-critique": {
    produces: null,
    accepts: ["image"],
    maxInputs: 2,
    generationMode: null,
    composer: null,
    creatable: false,
  },
};

/** kind 能力查询：退役/未知 kind 返回 null，调用方据此走拒绝路径。 */
export function nodeCapability(kind: unknown): NodeCapability | null {
  return isWorkflowNodeKind(kind) ? NODE_CAPABILITIES[kind] : null;
}

/** 可建 kind：菜单/快连/agent 词汇表共用这一个真源。 */
export const CREATABLE_NODE_KINDS: readonly WorkflowNodeKind[] = WORKFLOW_NODE_KINDS.filter(
  (kind) => NODE_CAPABILITIES[kind].creatable,
);

export function isCreatableNodeKind(kind: unknown): kind is WorkflowNodeKind {
  return isWorkflowNodeKind(kind) && NODE_CAPABILITIES[kind].creatable;
}

/** 输入端口显示条件：有接受面且上限大于零。 */
export function nodeAcceptsInput(kind: unknown): boolean {
  const cap = nodeCapability(kind);
  return cap !== null && cap.accepts.length > 0 && cap.maxInputs > 0;
}

/** 输出端口显示条件：有产出资源。 */
export function nodeProducesOutput(kind: unknown): boolean {
  const cap = nodeCapability(kind);
  return cap !== null && cap.produces !== null;
}

/** kind 级连线合法：源产出 ∈ 目标接受面。不含 maxInputs/自连/重复检查。 */
export function canConnectKinds(sourceKind: unknown, targetKind: unknown): boolean {
  const source = nodeCapability(sourceKind);
  const target = nodeCapability(targetKind);
  return source?.produces != null && target?.accepts.includes(source.produces) === true;
}

/** 目标当前入边数（maxInputs 判定的基数）。 */
export function countNodeInputs(workflow: WorkflowDocument, nodeId: WorkflowNodeId): number {
  return workflow.edges.reduce((count, edge) => count + (edge.target.nodeId === nodeId ? 1 : 0), 0);
}

/**
 * 连线阻断原因：null = 可连；返回一行中文原因供 banner/提示用。
 * 单一实现——isLegalConnectionTarget、connectWorkflowNodes、快连过滤共用。
 */
export function getConnectionBlockReason(
  workflow: WorkflowDocument,
  sourceNodeId: WorkflowNodeId,
  targetNodeId: WorkflowNodeId,
): string | null {
  if (sourceNodeId === targetNodeId) return "同一个节点不能自连。";
  const source = workflow.nodes.find((node) => node.id === sourceNodeId);
  const target = workflow.nodes.find((node) => node.id === targetNodeId);
  if (!source || !target) return "节点不存在。";
  const sourceCap = nodeCapability(source.kind);
  const targetCap = nodeCapability(target.kind);
  if (!sourceCap || !targetCap) return "已停用节点不可连线。";
  if (sourceCap.produces === null) return "源节点没有可输出的内容。";
  if (targetCap.maxInputs === 0 || !targetCap.accepts.includes(sourceCap.produces)) {
    return "目标节点不接受该类型输出。";
  }
  if (workflow.edges.some((edge) => edge.source.nodeId === sourceNodeId && edge.target.nodeId === targetNodeId)) {
    return "这两个节点已经连接。";
  }
  if (countNodeInputs(workflow, targetNodeId) >= targetCap.maxInputs) {
    return "目标节点输入已满。";
  }
  return null;
}

/**
 * 已持久化边的无效原因（不静默删除）：端点退役/缺失、类型矩阵不合、
 * 该边在目标入边中的序号超出 maxInputs。
 */
export function getPersistedEdgeInvalidReason(
  nodesById: Map<WorkflowNodeId, WorkflowNode>,
  edges: WorkflowEdge[],
  edge: WorkflowEdge,
): string | null {
  const source = nodesById.get(edge.source.nodeId);
  const target = nodesById.get(edge.target.nodeId);
  if (!source || !target) return "连线端点已不存在。";
  const sourceCap = nodeCapability(source.kind);
  const targetCap = nodeCapability(target.kind);
  if (!sourceCap || !targetCap) return "连线端点类型已停用。";
  if (sourceCap.produces === null || !targetCap.accepts.includes(sourceCap.produces)) {
    return "该连线类型组合已不受支持。";
  }
  const incomingIndex = edges
    .filter((item) => item.target.nodeId === edge.target.nodeId)
    .indexOf(edge);
  if (incomingIndex >= targetCap.maxInputs) return "超出目标节点输入上限。";
  return null;
}

/**
 * Mirrors harness/standards/contracts/studio-agent-api-v1.md
 * FE and BE must not drift field names without updating the contract.
 */

export type AgentProtocol =
  | "anthropic_messages"
  | "openai_chat_completions"
  | "openai_responses";

export type ComposerModality = "text" | "image" | "video" | "audio";
export type ComposerOperation = "generate" | "translate" | "polish" | "rewrite";
export type ComposerReferenceSlot =
  | "reference" | "first-frame" | "last-frame" | "image" | "audio" | "text" | "style" | "motion" | "voice";

export type ComposerReference = {
  referenceId: string;
  sourceNodeId: string;
  sourceNodeKind: ComposerModality;
  edgeId?: string;
  slot: ComposerReferenceSlot;
  ordinal: number;
  assetId?: string;
};

export type ComposerDraft = {
  schemaVersion: "1";
  projectId: string;
  nodeId: string;
  nodeKind: ComposerModality;
  modality: ComposerModality;
  operation: ComposerOperation;
  prompt?: string;
  richText?: Record<string, unknown>;
  references: ComposerReference[];
  modelId?: string;
  parameters: Record<string, unknown>;
  clientRequestId: string;
};

export type ComposerQuote = {
  quoteId: string;
  modelId: string;
  modality: ComposerModality;
  operation: ComposerOperation;
  estimatedCredits: number;
  balance: number;
  expiresAt: string;
  warnings: string[];
};

export type ComposerSubmissionStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";
export type ComposerSubmission = {
  submissionId: string;
  status: ComposerSubmissionStatus;
  modality: ComposerModality;
  taskId?: string;
  reservedCredits: number;
  progress?: number;
  result?: {
    markdown?: string;
    richText?: Record<string, unknown>;
    assetIds?: string[];
    outputNodeId?: string;
    linkedReferences?: Array<Record<string, unknown>>;
  };
  error?: { code: string; message: string };
};

export type ComposerModelCapabilities = {
  supportedOperations: ComposerOperation[];
  supportedReferenceSlots: ComposerReferenceSlot[];
  supportedGenerationTypes?: Array<"text-to-video" | "image-to-video" | "first-frame" | "first-last-frame" | "multi-reference">;
  parameterSchema?: Record<string, unknown>;
  maxPromptCharacters?: number;
};

export type AgentSession = {
  id: string;
  workspaceId: string;
  projectId?: string | null;
  title: string;
  status: "active" | "archived" | "closed";
  providerId: string;
  modelId: string;
  protocol: AgentProtocol;
  createdAt: string;
  updatedAt: string;
  lastMessageAt?: string | null;
  /** Bound skill public ids (from session metadata). */
  selectedSkillIds?: string[] | null;
  /** Session-scoped tool permission mode (from session metadata); default request_approval. */
  permissionMode?: AgentPermissionMode | null;
};

/**
 * Session-scoped tool permission mode (contract §2.5):
 * - read_only: analyze/answer only; canvas/worldbook/timeline writes and generation are refused.
 * - request_approval: every write tool suspends for an explicit user decision (default).
 * - auto: authorized canvas operations apply automatically; generation/deletion keep their own confirmation.
 */
export type AgentPermissionMode = "read_only" | "request_approval" | "auto";

export type AgentMessage = {
  id: string;
  sessionId: string;
  role: "user" | "assistant" | "tool" | "system" | "ask_user";
  content: Record<string, unknown>;
  /** v1.1：assistant 消息每回合 token 用量（Context 用量环数据源）。 */
  tokenInput?: number | null;
  tokenOutput?: number | null;
  /** Y3-PR1：服务商报告的缓存读写桶；null = 未上报（UI 显示「—」）。 */
  cacheReadTokens?: number | null;
  cacheCreationTokens?: number | null;
  reasoningTokens?: number | null;
  /** 本回合实际扣费积分（billing_credit_ledger）；null/0 = 未扣费（BYOK/截断）。 */
  creditsCharged?: number | null;
  createdAt: string;
};

/** 契约 §2.4 sendMessage.attachments：结构化上下文引用。label 仅本地 chip 展示名，发送时剥离不上行。 */
export type AgentSendAttachment = { kind: "asset" | "node"; assetId?: string; nodeId?: string; label?: string };

/** 契约 §10.1 parts 词表（AI Elements message 渲染词表，零胶水）。 */
export type AgentMessagePart =
  | { type: "text"; text: string; state?: "streaming" | "done"; partId?: string }
  | { type: "reasoning"; text: string; state?: "streaming" | "done"; partId?: string }
  | {
      type: "tool";
      toolName: string;
      callId: string;
      args?: Record<string, unknown>;
      result?: Record<string, unknown>;
      ok?: boolean;
      /** run 挂起/终止时该次调用没有返回结果（契约 §10.1），UI 按「已中断」呈现。 */
      interrupted?: boolean;
      state: "running" | "finished";
    }
  | { type: "task"; taskId: string; title: string; status: string; detail?: Record<string, unknown> }
  | { type: "source"; sourceId: string; label: string; uri?: string }
  | { type: "file"; fileId: string; kind: "asset" | "node"; label?: string }
  /**
   * Y3-PR2 上下文压缩分隔条：不是一条对话消息，而是会话流里的一条分隔条。
   * 成功带条目数与可展开摘要；失败（裁决 #4：memory 条目一个没丢）只给轻提示。
   */
  | {
      type: "compaction";
      summarizedItems: number;
      keptItems: number;
      summary?: string;
      failed?: boolean;
      reason?: string;
    };

/**
 * One durable APPROVAL wait, as returned by the approvals API / `approval.requested`
 * SSE payload. `arguments` is the parsed tool-call arguments map; the wait — not the
 * client — is the source of truth for what is being approved.
 */
export type AgentApproval = {
  waitId: string;
  executionId?: string;
  toolName?: string;
  callId?: string;
  arguments?: Record<string, unknown>;
  createdAtEpochMs?: number;
};

/** Response of POST .../approvals/{waitId}: the parked run resolved and a resume run continues. */
export type ApprovalDecisionResult = {
  ok?: boolean;
  waitId?: string;
  decision?: "approve" | "reject";
  idempotent?: boolean;
  run: AgentRun;
  streamUrl: string;
  /** Present when an approved request_generation created a task. */
  taskId?: string;
  /** Y7-PR3：批批准后返回（GenerationBatchCase.Outcome.deliveryExtras）。 */
  batchId?: string;
  taskIds?: string[];
  approvedIndexes?: number[];
};

/** `content` of an assistant message. Everything past `text` is optional and runtime-dependent. */
export type AgentAssistantContent = {
  text?: string;
  live?: boolean;
  runtime?: "react" | "dialtone-fallback";
};

export type AgentRun = {
  id: string;
  sessionId: string;
  status: "queued" | "running" | "waiting_user" | "waiting_approval" | "waiting_async" | "succeeded" | "failed" | "cancelled";
  triggerKind: "user_message" | "resume_ask_user" | "resume_approval" | "resume_async" | "opening" | "system";
  errorCode?: string | null;
  errorMessage?: string | null;
  startedAt: string;
  finishedAt?: string | null;
};

/**
 * Y7-PR3 G11：审批时逐项改模型/规格的窄字段（后端 ApprovalItemRequestDTO）。
 * prompt / referenceAssetIds / 目标节点由 host 持有，客户端回传一律被忽略。
 * index 是 wait.arguments.items 的数组下标，后端按它把编辑合并回原项。
 */
export type BatchApprovalItemEdit = {
  index: number;
  selected: boolean;
  modelId: string;
  spec: Record<string, unknown>;
};

/** 审批决议体（ApprovalDecisionRequestDTO 的前端可用子集）。 */
export type BatchApprovalDecisionBody = {
  decision: "approve" | "reject";
  note?: string;
  quoteId?: string;
  items?: BatchApprovalItemEdit[];
};

/** POST .../approvals/{waitId}/quote 响应（GenerationBatchCase.quote）。 */
export type BatchQuoteItem = {
  index: number;
  selected: boolean;
  modelId?: string | null;
  spec?: Record<string, unknown> | null;
  count?: number | null;
  estimatedCredits: number;
};

export type BatchQuote = {
  ok: boolean;
  waitId: string;
  quoteId: string;
  /** 服务端 5 分钟 TTL；过期只提示重新报价，批准时服务端仍会重算。 */
  expiresAt: string;
  items: BatchQuoteItem[];
  totalCredits: number;
  balance: number;
  warnings: string[];
};

/** 批状态机（设计 §3.3；GenerationBatchSummary.status 同词表）。 */
export type GenerationBatchStatus = "queued" | "running" | "succeeded" | "partial" | "failed" | "cancelled";

export type GenerationBatchItemStatus =
  | "pending" | "queued" | "submitted" | "running"
  | "succeeded" | "failed" | "cancelled" | "not_selected";

/** GET /api/v1/generation-batches/{batchId} 的逐项视图（GenerationBatchControl.view）。 */
export type GenerationBatchItemView = {
  index: number;
  selected: boolean;
  status: GenerationBatchItemStatus;
  taskId?: string | null;
  reused?: boolean;
  modelId?: string | null;
  spec?: Record<string, unknown> | null;
  task?: {
    taskId: string;
    status: string;
    assetIds: string[];
    error?: { code: string; message: string; retryable?: boolean };
  };
};

export type GenerationBatchDetail = {
  batchId: string;
  status: GenerationBatchStatus;
  approvalWaitId: string;
  itemCount: number;
  selectedCount: number;
  totalCredits: number;
  createdAt: string;
  updatedAt: string;
  items: GenerationBatchItemView[];
};

export type ModelCatalogItem = {
  id: string;
  modality: "chat" | ComposerModality | "embedding";
  providerId: string;
  protocol: AgentProtocol | "provider_native";
  displayName: string;
  contextWindowTokens?: number | null;
  supportsVision: boolean;
  supportsTools: boolean;
  enabled: boolean;
  /**
   * BYOK 常驻条目的凭据就绪派生（后端下发，仅 catalogScope=user 时出现）：
   * false = 凭据缺失/停用 → 选择面禁用并引导 /settings，提交侧硬拒绝。
   * 官方域条目不携带该字段。
   */
  credentialReady?: boolean;
  /** 每次调用消耗的积分（用于前端展示与预估） */
  creditCost?: number;
  composerCapabilities?: ComposerModelCapabilities;
  /** 使用此模型所需的最低订阅档位标识 */
  minModelTier?: string;
  metadata?: Record<string, unknown>;
  /** 该模型 enabled 路由覆盖的启用渠道数（渠道=provider_instance 行）；0/缺省 → 行内不渲染。 */
  channelCount?: number | null;
  /** 主 provider_instance 的人类可读名；缺省 → 行内不渲染。 */
  providerDisplayName?: string | null;
  /** models.dev logo 标识（后端按 catalog metadata.providerBrandId 下发）；缺省回退首字母块。 */
  providerBrandId?: string | null;
  /** 每百万 token 定价（catalog metadata.pricing 透传）；BYOK 常驻条目不下发。 */
  pricingPerMillionTokens?: { input?: number | null; output?: number | null; unit?: string | null } | null;
  /** 运营标签（catalog metadata.opsTags 透传）；缺失/空 → 不渲染 chips。 */
  opsTags?: Array<{ kind?: string | null; label: string; value?: string | null }> | null;
};

export type SendMessageResponse = {
  message: AgentMessage;
  run: AgentRun;
  streamUrl: string;
};

export type AgentSseEvent = {
  schemaVersion: 1;
  runId: string;
  sessionId: string;
  type: string;
  ts: string;
  payload: Record<string, unknown>;
};

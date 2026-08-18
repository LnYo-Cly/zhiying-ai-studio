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
};

export type AgentMessage = {
  id: string;
  sessionId: string;
  role: "user" | "assistant" | "tool" | "system" | "ask_user";
  content: Record<string, unknown>;
  /** v1.1：assistant 消息每回合 token 用量（Context 用量环数据源）。 */
  tokenInput?: number | null;
  tokenOutput?: number | null;
  createdAt: string;
};

/** 契约 §2.4 sendMessage.attachments：结构化上下文引用。 */
export type AgentSendAttachment = { kind: "asset" | "node"; assetId?: string; nodeId?: string };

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
      state: "running" | "finished";
    }
  | { type: "task"; taskId: string; title: string; status: string; detail?: Record<string, unknown> }
  | { type: "source"; sourceId: string; label: string; uri?: string }
  | { type: "file"; fileId: string; kind: "asset" | "node"; label?: string };

/** A canvas op batch recorded by the backend `workspace_propose_ops` tool. Host previews, then applies. */
export type WorkspaceOpsPreview = {
  previewId?: string;
  summary?: string;
  status?: "pending_host_apply";
  ops?: unknown[];
};

/**
 * A generation the agent proposed but the host has NOT run. Generation spends real money, so it
 * follows the same propose/confirm rule as canvas ops; confirm it to get a task.
 */
export type AgentGenerationIntent = {
  previewId: string;
  status: "needs_confirm";
  modality?: string | null;
  modelId?: string | null;
  prompt?: string | null;
  aspectRatio?: string | null;
};

/** The result of confirming an intent: a queued task. */
export type AgentGenerationTask = {
  previewId?: string;
  ok?: boolean;
  taskId?: string;
  status?: string;
  model?: string;
  error?: string;
};

/** `content` of an assistant message. Everything past `text` is optional and runtime-dependent. */
export type AgentAssistantContent = {
  text?: string;
  live?: boolean;
  runtime?: "react" | "dialtone-fallback";
  workspaceOpsPreviews?: WorkspaceOpsPreview[];
  /** Proposed, not run. Confirm to create the task. */
  generationIntents?: AgentGenerationIntent[];
};

export type AgentRun = {
  id: string;
  sessionId: string;
  status: "queued" | "running" | "waiting_user" | "succeeded" | "failed" | "cancelled";
  triggerKind: "user_message" | "resume_ask_user" | "opening" | "system";
  errorCode?: string | null;
  errorMessage?: string | null;
  startedAt: string;
  finishedAt?: string | null;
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
  /** 每次调用消耗的积分（用于前端展示与预估） */
  creditCost?: number;
  composerCapabilities?: ComposerModelCapabilities;
  /** 使用此模型所需的最低订阅档位标识 */
  minModelTier?: string;
  metadata?: Record<string, unknown>;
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

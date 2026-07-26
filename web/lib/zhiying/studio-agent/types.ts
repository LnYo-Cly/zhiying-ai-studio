/**
 * Mirrors harness/standards/contracts/studio-agent-api-v1.md
 * FE and BE must not drift field names without updating the contract.
 */

export type AgentProtocol =
  | "anthropic_messages"
  | "openai_chat_completions"
  | "openai_responses";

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
};

export type AgentMessage = {
  id: string;
  sessionId: string;
  role: "user" | "assistant" | "tool" | "system" | "ask_user";
  content: Record<string, unknown>;
  createdAt: string;
};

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
  modality: "chat" | "image" | "video" | "embedding";
  providerId: string;
  protocol: AgentProtocol | "provider_native";
  displayName: string;
  contextWindowTokens?: number | null;
  supportsVision: boolean;
  supportsTools: boolean;
  enabled: boolean;
  /** 每次调用消耗的积分（用于前端展示与预估） */
  creditCost?: number;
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

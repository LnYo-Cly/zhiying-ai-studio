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

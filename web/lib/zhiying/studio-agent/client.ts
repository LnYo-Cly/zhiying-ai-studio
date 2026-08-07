import type {
  AgentGenerationTask,
  AgentMessage,
  AgentSession,
  ModelCatalogItem,
  SendMessageResponse,
} from "./types";
import { api } from "@/lib/auth/auth-client";

export type AskUserPending = {
  id: string;
  runId: string;
  sessionId: string;
  status: string;
  request: {
    type?: string;
    question?: string;
    allowFreeText?: boolean;
    options?: Array<{ id: string; label: string }>;
  };
  createdAt?: string;
};

export function listModels(modality?: string) {
  const q = modality ? `?modality=${encodeURIComponent(modality)}` : "";
  return api<ModelCatalogItem[]>(`/api/v1/studio/models${q}`);
}

export function openSession(body: {
  workspaceId: string;
  projectId?: string;
  title?: string;
  modelId?: string;
  selectedSkillIds?: string[];
}) {
  return api<AgentSession>("/api/v1/studio/agent/sessions", { method: "POST", body });
}

export function listSessions(workspaceId: string) {
  return api<AgentSession[]>(
    `/api/v1/studio/agent/sessions?workspaceId=${encodeURIComponent(workspaceId)}`,
  );
}

export function listMessages(sessionId: string) {
  return api<AgentMessage[]>(`/api/v1/studio/agent/sessions/${sessionId}/messages`);
}

export function listPendingAskUser(sessionId: string) {
  return api<AskUserPending[]>(`/api/v1/studio/agent/sessions/${sessionId}/ask-user/pending`);
}

export function sendMessage(
  sessionId: string,
  body: {
    text: string;
    clientRequestId?: string;
    selectedSkillIds?: string[];
    workspaceSnapshot?: Record<string, unknown>;
  },
) {
  return api<SendMessageResponse>(`/api/v1/studio/agent/sessions/${sessionId}/messages`, {
    method: "POST",
    body,
  });
}

/** Turn an agent-proposed generation into a real queued task. Costs credits. */
export function confirmGenerationIntent(sessionId: string, previewId: string) {
  return api<AgentGenerationTask>(
    `/api/v1/studio/agent/sessions/${sessionId}/generation-intents/${previewId}/confirm`,
    { method: "POST" },
  );
}

export function answerAskUser(
  askUserId: string,
  body: { optionId?: string; freeText?: string },
) {
  return api<SendMessageResponse>(`/api/v1/studio/agent/ask-user/${askUserId}/answer`, {
    method: "POST",
    body,
  });
}

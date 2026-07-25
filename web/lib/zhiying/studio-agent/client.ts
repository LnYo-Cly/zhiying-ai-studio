import type {
  AgentMessage,
  AgentSession,
  ModelCatalogItem,
  SendMessageResponse,
} from "./types";
import { api } from "@/lib/auth/auth-client";

// Thin client bound to studio-agent-api-v1. Uses existing auth fetch helper.

export function listModels(modality?: string) {
  const q = modality ? `?modality=${encodeURIComponent(modality)}` : "";
  return api<ModelCatalogItem[]>(`/api/v1/studio/models${q}`);
}

export function openSession(body: {
  workspaceId: string;
  projectId?: string;
  title?: string;
  modelId?: string;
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

export function sendMessage(
  sessionId: string,
  body: { text: string; clientRequestId?: string },
) {
  return api<SendMessageResponse>(`/api/v1/studio/agent/sessions/${sessionId}/messages`, {
    method: "POST",
    body,
  });
}

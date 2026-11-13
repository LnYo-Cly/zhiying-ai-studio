import { api } from "@/lib/auth/auth-client";
import type { ThinkingLevel } from "./thinking-level";

export type ThinkingPreference = {
  modelId: string;
  level: ThinkingLevel;
  supported: boolean;
  levels: string[];
};

export function getThinkingPreference(modelId: string) {
  return api<ThinkingPreference>(
    `/api/v1/studio/agent/preferences/thinking?modelId=${encodeURIComponent(modelId)}`,
  );
}

export function saveThinkingPreference(modelId: string, level: ThinkingLevel) {
  return api<ThinkingPreference>("/api/v1/studio/agent/preferences/thinking", {
    method: "PUT",
    body: { modelId, level },
  });
}

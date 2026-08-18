import { api } from "@/lib/auth/auth-client";

/* ── Model catalog（可用模型）── 后端 ModelDefinitionResponseDTO */

export type ModelRow = {
  id: string;
  modality: string;
  providerInstanceId: string;
  protocol: string;
  displayName: string;
  contextWindowTokens: number | null;
  supportsVision: boolean;
  supportsTools: boolean;
  enabled: boolean;
  metadataJson: string | null;
  creditCost: number;
  minModelTier: string | null;
};

export type ModelSaveBody = {
  id: string;
  modality: string;
  providerInstanceId: string;
  protocol: string;
  displayName: string;
  contextWindowTokens: number | null;
  supportsVision: boolean;
  supportsTools: boolean;
  enabled: boolean;
  metadataJson: string | null;
  creditCost: number | null;
  minModelTier: string | null;
};

export function listModels() {
  return api<ModelRow[]>("/api/v1/admin/models");
}

export function saveModel(body: ModelSaveBody) {
  return api<ModelRow>("/api/v1/admin/models", { method: "POST", body });
}

export type ModelRouteRow = {
  routeId: string;
  modelId: string;
  providerInstanceId: string;
  credentialId: string | null;
  modality: string;
  operation: string;
  priority: number;
  enabled: boolean;
  metadataJson: string | null;
};

export type ModelRouteSaveBody = {
  routeId: string;
  modelId: string;
  providerInstanceId: string;
  credentialId?: string | null;
  modality: string;
  operation: string;
  priority?: number | null;
  enabled: boolean;
  metadataJson?: string | null;
};

export function listModelRoutes(modelId: string) {
  return api<ModelRouteRow[]>(
    `/api/v1/admin/models/${encodeURIComponent(modelId)}/routes`,
  );
}

export function saveModelRoute(body: ModelRouteSaveBody) {
  return api<ModelRouteRow>("/api/v1/admin/model-routes", { method: "POST", body });
}

export type ModelCapabilityRow = {
  capabilityId: string;
  modelId: string;
  operation: string;
  referenceSlot: string | null;
  generationType: string | null;
  parameterSchema: string | null;
  enabled: boolean;
};

export type ModelCapabilitySaveBody = {
  capabilityId: string;
  modelId: string;
  operation: string;
  referenceSlot?: string | null;
  generationType?: string | null;
  parameterSchema?: string | null;
  enabled: boolean;
};

export function listModelCapabilities(modelId: string) {
  return api<ModelCapabilityRow[]>(
    `/api/v1/admin/models/${encodeURIComponent(modelId)}/capabilities`,
  );
}

export function saveModelCapability(body: ModelCapabilitySaveBody) {
  return api<ModelCapabilityRow>("/api/v1/admin/model-capabilities", {
    method: "POST",
    body,
  });
}

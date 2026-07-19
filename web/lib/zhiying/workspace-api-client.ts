import { getAccessToken } from "@/lib/auth/auth-client";
import type { AssetLibrary, CharacterCard, ReferenceImageAsset, SceneCard } from "@/lib/zhiying/asset-model";

export type BackendProject = {
  schemaVersion: "project.v1";
  projectId: string;
  title: string;
  description: string | null;
  status: "active" | "archived";
  createdAt: string;
  updatedAt: string;
};

export type BackendAsset = {
  schemaVersion: "asset.v1";
  assetId: string;
  projectId: string;
  type: "character" | "scene" | "reference_image" | "prop" | "costume" | "voice" | "audio" | "video" | "other";
  name: string;
  status: "active" | "archived";
  tags: string[];
  storageUri: string | null;
  previewUri: string | null;
  metadata: Record<string, unknown>;
  files: unknown[];
  createdAt: string;
  updatedAt: string;
};

export type BackendWorkspace = {
  project: BackendProject | null;
  assets: BackendAsset[];
};

export type BackendSyncResult = BackendWorkspace & {
  createdAssets: BackendAsset[];
  skippedAssets: number;
};

export type WorkspaceApiError = Error & {
  code?: string;
  requestId?: string;
  retryable?: boolean;
  status?: number;
};

type ProjectListResponse = {
  schemaVersion: "project-list.v1";
  projects: BackendProject[];
};

type AssetListResponse = {
  schemaVersion: "asset-list.v1";
  assets: BackendAsset[];
};

type ApiErrorEnvelope = {
  error?: {
    code?: string;
    message?: string;
    retryable?: boolean;
    requestId?: string;
  };
};

type AssetCreateInput = {
  type: BackendAsset["type"];
  name: string;
  tags: string[];
  status: "active";
  metadata: Record<string, unknown>;
};

const PROJECT_TITLE_PREFIX = "知影资产库";
const METADATA_SCHEMA = "zhiying.backend-asset-link.v1";

export async function loadBackendWorkspace(library: AssetLibrary): Promise<BackendWorkspace> {
  const token = requireAccessToken();
  const project = await findLibraryProject(token, library);
  if (!project) {
    return { project: null, assets: [] };
  }

  return {
    project,
    assets: await listAssets(token, project.projectId),
  };
}

export async function syncAssetLibraryToBackend(library: AssetLibrary): Promise<BackendSyncResult> {
  const token = requireAccessToken();
  const project = await ensureLibraryProject(token, library);
  const existingAssets = await listAssets(token, project.projectId);
  const seen = new Set(existingAssets.map((asset) => canonicalKey(asset.metadata)).filter(isDefined));
  const inputs = buildAssetCreateInputs(library);
  const createdAssets: BackendAsset[] = [];

  for (const input of inputs) {
    const key = canonicalKey(input.metadata);
    if (key && seen.has(key)) {
      continue;
    }

    const created = await createAsset(token, project.projectId, input);
    createdAssets.push(created);
    if (key) {
      seen.add(key);
    }
  }

  return {
    project,
    assets: await listAssets(token, project.projectId),
    createdAssets,
    skippedAssets: inputs.length - createdAssets.length,
  };
}

export function getBackendProjectTitle(library: AssetLibrary) {
  return `${PROJECT_TITLE_PREFIX} · ${library.projectId}`;
}

function buildAssetCreateInputs(library: AssetLibrary): AssetCreateInput[] {
  return [
    ...library.referenceImages.map((reference) => referenceImageInput(library, reference)),
    ...library.characters.map((character) => characterInput(library, character)),
    ...library.scenes.map((scene) => sceneInput(library, scene)),
  ];
}

function referenceImageInput(library: AssetLibrary, reference: ReferenceImageAsset): AssetCreateInput {
  return {
    type: "reference_image",
    name: reference.label,
    tags: safeTags(["reference-image", reference.role, ...reference.tags]),
    status: "active",
    metadata: canonicalMetadata(library, "reference-image", reference.id, reference),
  };
}

function characterInput(library: AssetLibrary, character: CharacterCard): AssetCreateInput {
  return {
    type: "character",
    name: character.name,
    tags: safeTags(["character", ...character.relationships.slice(0, 6)]),
    status: "active",
    metadata: canonicalMetadata(library, "character", character.id, character),
  };
}

function sceneInput(library: AssetLibrary, scene: SceneCard): AssetCreateInput {
  return {
    type: "scene",
    name: scene.name,
    tags: safeTags(["scene", scene.location, scene.mood]),
    status: "active",
    metadata: canonicalMetadata(library, "scene", scene.id, scene),
  };
}

function canonicalMetadata(library: AssetLibrary, canonicalKind: string, canonicalId: string, payload: unknown) {
  return {
    schemaVersion: METADATA_SCHEMA,
    sourceLibraryProjectId: library.projectId,
    canonicalKind,
    canonicalId,
    payload,
  };
}

async function ensureLibraryProject(token: string, library: AssetLibrary) {
  const existing = await findLibraryProject(token, library);
  if (existing) {
    return existing;
  }

  return request<BackendProject>("/api/v1/projects", {
    method: "POST",
    token,
    body: {
      title: getBackendProjectTitle(library),
      description: `由 /studio 资产工作台同步的 G0 后端项目；sourceLibraryProjectId=${library.projectId}`,
    },
  });
}

async function findLibraryProject(token: string, library: AssetLibrary) {
  const title = getBackendProjectTitle(library);
  const response = await request<ProjectListResponse>("/api/v1/projects", { token });
  return response.projects.find((project) => project.title === title && project.status === "active") ?? null;
}

async function listAssets(token: string, projectId: string) {
  const response = await request<AssetListResponse>(`/api/v1/projects/${encodeURIComponent(projectId)}/assets`, {
    token,
  });
  return response.assets;
}

async function createAsset(token: string, projectId: string, body: AssetCreateInput) {
  return request<BackendAsset>(`/api/v1/projects/${encodeURIComponent(projectId)}/assets`, {
    method: "POST",
    token,
    body,
  });
}

async function request<T>(path: string, options: { method?: string; body?: unknown; token: string }) {
  const response = await fetch(`/api/backend${path}`, {
    method: options.method ?? "GET",
    headers: {
      Accept: "application/json",
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      Authorization: `Bearer ${options.token}`,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: "no-store",
  });

  const text = await response.text();
  const data = parseJson<T | ApiErrorEnvelope>(text);
  if (!response.ok) {
    throw toWorkspaceApiError(response.status, data as ApiErrorEnvelope);
  }
  return data as T;
}

function requireAccessToken() {
  const token = getAccessToken();
  if (!token) {
    const error = new Error("请先登录，再把资产库同步到后端。") as WorkspaceApiError;
    error.code = "auth_required";
    error.status = 401;
    return fail(error);
  }
  return token;
}

function fail(error: WorkspaceApiError): never {
  throw error;
}

function parseJson<T>(text: string) {
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined as T;
  }
}

function toWorkspaceApiError(status: number, data?: ApiErrorEnvelope) {
  const error = new Error(data?.error?.message || `请求失败（HTTP ${status}），请稍后重试。`) as WorkspaceApiError;
  error.status = status;
  error.code = data?.error?.code;
  error.requestId = data?.error?.requestId;
  error.retryable = data?.error?.retryable;
  return error;
}

function canonicalKey(metadata: unknown) {
  if (!isRecord(metadata)) return null;
  const kind = metadata.canonicalKind;
  const id = metadata.canonicalId;
  if (typeof kind !== "string" || typeof id !== "string") return null;
  return `${kind}:${id}`;
}

function safeTags(tags: string[]) {
  return Array.from(new Set(tags.map((tag) => tag.trim()).filter(Boolean))).slice(0, 50);
}

function isDefined<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

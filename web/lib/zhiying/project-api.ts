import { api } from "@/lib/auth/auth-client";

export type Project = {
  schemaVersion: string;
  projectId: string;
  title: string;
  description: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
};

export type AssetFile = {
  schemaVersion: string;
  fileId: string;
  assetId: string;
  kind: string;
  storageUri: string;
  checksumSha256: string;
  sizeBytes: number;
  originalFilename: string;
  contentType: string;
  createdAt: string;
};

export type Asset = {
  schemaVersion: string;
  assetId: string;
  projectId: string;
  type: string;
  name: string;
  status: string;
  tags: string[];
  storageUri: string | null;
  previewUri: string | null;
  metadata: unknown;
  files: AssetFile[];
  createdAt: string;
  updatedAt: string;
};

export async function listProjects() {
  const data = await api<{ schemaVersion: string; projects: Project[] }>("/api/v1/projects");
  return data.projects;
}

export async function createProject(input: { title: string; description?: string }) {
  return api<Project>("/api/v1/projects", { method: "POST", body: input });
}

export async function getProject(projectId: string) {
  return api<Project>(`/api/v1/projects/${encodeURIComponent(projectId)}`);
}

export async function deleteProject(projectId: string) {
  await api<void>(`/api/v1/projects/${encodeURIComponent(projectId)}`, { method: "DELETE" });
}

export async function listAssets(projectId: string, query?: { type?: string; status?: string }) {
  const params = new URLSearchParams();
  if (query?.type) params.set("type", query.type);
  if (query?.status) params.set("status", query.status);
  const suffix = params.toString() ? `?${params}` : "";
  const data = await api<{ schemaVersion: string; assets: Asset[] }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/assets${suffix}`
  );
  return data.assets;
}

export async function createAsset(
  projectId: string,
  input: { type: string; name: string; tags?: string[]; status?: string; metadata?: unknown }
) {
  return api<Asset>(`/api/v1/projects/${encodeURIComponent(projectId)}/assets`, {
    method: "POST",
    body: input,
  });
}

export async function uploadAssetFile(projectId: string, assetId: string, file: File, kind = "original") {
  const formData = new FormData();
  formData.append("file", file);
  const path = `/api/v1/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}/files?kind=${encodeURIComponent(kind)}`;
  return api<AssetFile>(path, { method: "POST", formData });
}

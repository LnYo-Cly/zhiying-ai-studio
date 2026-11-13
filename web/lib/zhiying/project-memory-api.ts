import { api } from "@/lib/auth/auth-client";

/**
 * Y3-PR3 / G6：项目级 Agent 记忆 API（对应后端 /api/v1/projects/{id}/agent-memories）。
 *
 * 列表与检索都以 projectId 为路径参数——前端不把项目 id 放进请求体，
 * 与 memory_search 的「租户边界不进模型入参」同一条规则。
 */

export const PROJECT_MEMORY_LIST_SCHEMA = "project-memory-list.v1" as const;

export const PROJECT_MEMORY_KINDS = ["character", "scene", "style", "decision", "preference", "fact"] as const;

export type ProjectMemoryKind = (typeof PROJECT_MEMORY_KINDS)[number];

export const PROJECT_MEMORY_KIND_LABELS: Record<ProjectMemoryKind, string> = {
  character: "角色",
  scene: "场景",
  style: "风格",
  decision: "决定",
  preference: "偏好",
  fact: "事实",
};

export type ProjectMemoryItem = {
  id: string;
  kind: ProjectMemoryKind;
  text: string;
  confidence: number;
  sourceSessionId: string | null;
  createdAt: string;
  updatedAt: string;
  score: number | null;
};

export type ProjectMemoryList = {
  projectId: string;
  items: ProjectMemoryItem[];
};

export async function loadProjectMemories(
  projectId: string,
  filters: { kind?: ProjectMemoryKind | null; query?: string } = {},
): Promise<ProjectMemoryList> {
  const params = new URLSearchParams();
  if (filters.kind) params.set("kind", filters.kind);
  const query = filters.query?.trim();
  if (query) params.set("q", query);
  const suffix = params.size ? `?${params.toString()}` : "";
  const value = await api<unknown>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/agent-memories${suffix}`,
  );
  const raw = value as { schemaVersion?: unknown; projectId?: unknown; items?: unknown };
  if (raw?.schemaVersion !== PROJECT_MEMORY_LIST_SCHEMA || !Array.isArray(raw.items)) {
    throw new Error("记忆列表响应格式不正确");
  }
  return {
    projectId: typeof raw.projectId === "string" ? raw.projectId : projectId,
    items: raw.items.map((item) => parseItem(item as Record<string, unknown>)),
  };
}

export async function deleteProjectMemory(projectId: string, memoryId: string): Promise<void> {
  await api<unknown>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/agent-memories/${encodeURIComponent(memoryId)}`,
    { method: "DELETE" },
  );
}

/** 清空本项目全部记忆（owner）；返回后端报告的影响行数。 */
export async function clearProjectMemories(projectId: string): Promise<number> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/agent-memories`, {
    method: "DELETE",
  });
  return typeof value === "number" ? value : 0;
}

export async function loadProjectMemoryEnabled(projectId: string): Promise<boolean> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/agent-memories/settings`);
  const raw = value as { enabled?: unknown };
  if (typeof raw?.enabled !== "boolean") throw new Error("记忆开关响应格式不正确");
  return raw.enabled;
}

export async function updateProjectMemoryEnabled(projectId: string, enabled: boolean): Promise<boolean> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/agent-memories/settings`, {
    method: "PUT",
    body: { enabled },
  });
  const raw = value as { enabled?: unknown };
  if (typeof raw?.enabled !== "boolean") throw new Error("记忆开关响应格式不正确");
  return raw.enabled;
}

function parseItem(raw: Record<string, unknown>): ProjectMemoryItem {
  if (typeof raw?.id !== "string" || typeof raw?.text !== "string") {
    throw new Error("记忆条目格式不正确");
  }
  const kind = PROJECT_MEMORY_KINDS.includes(raw.kind as ProjectMemoryKind)
    ? (raw.kind as ProjectMemoryKind)
    : "fact";
  return {
    id: raw.id,
    kind,
    text: raw.text,
    confidence: typeof raw.confidence === "number" ? raw.confidence : 0,
    sourceSessionId: typeof raw.sourceSessionId === "string" ? raw.sourceSessionId : null,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
    score: typeof raw.score === "number" ? raw.score : null,
  };
}

import { api } from "@/lib/auth/auth-client";

/**
 * C2 项目活动流：项目内生成/画布/评论三类操作的时间线（只读）。
 *
 * 与其它业务 API 一样走 `api()`（自动加 `/api/backend` 前缀并带鉴权），
 * 后端非 2xx 由 `api()` 抛错，面板据此渲染失败态。
 */

export type ProjectActivityCategory = "generation" | "canvas" | "comment";

export type ProjectActivityItem = {
  id: string;
  category: ProjectActivityCategory;
  kind: string;
  actorId: string;
  actorName: string;
  summary: string;
  detail: string | null;
  nodeId: string | null;
  occurredAt: string;
};

export type ProjectActivity = {
  projectId: string;
  items: ProjectActivityItem[];
};

export async function listProjectActivity(projectId: string, limit = 40): Promise<ProjectActivity> {
  const value = await api<unknown>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/activity?limit=${limit}`,
  );
  const raw = value as { projectId?: unknown; items?: unknown };
  return {
    projectId: typeof raw?.projectId === "string" ? raw.projectId : projectId,
    items: Array.isArray(raw?.items) ? raw.items.map(parseItem) : [],
  };
}

function parseItem(value: unknown): ProjectActivityItem {
  const raw = value as Record<string, unknown>;
  const category: ProjectActivityCategory =
    raw.category === "canvas" || raw.category === "comment" ? raw.category : "generation";
  return {
    id: typeof raw.id === "string" ? raw.id : "",
    category,
    kind: typeof raw.kind === "string" ? raw.kind : "",
    actorId: typeof raw.actorId === "string" ? raw.actorId : "",
    actorName: typeof raw.actorName === "string" ? raw.actorName : "",
    summary: typeof raw.summary === "string" ? raw.summary : "",
    detail: typeof raw.detail === "string" ? raw.detail : null,
    nodeId: typeof raw.nodeId === "string" ? raw.nodeId : null,
    occurredAt: typeof raw.occurredAt === "string" ? raw.occurredAt : "",
  };
}

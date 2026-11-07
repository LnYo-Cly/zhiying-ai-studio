import { api } from "@/lib/auth/auth-client";

/** 画布评论（P2）：异步留言锚定节点/坐标；扁平列表带 parentId，由前端按根评论分组。 */

export type CanvasComment = {
  id: string;
  authorName: string;
  parentId: string | null;
  nodeId: string | null;
  canvasX: number;
  canvasY: number;
  body: string;
  resolved: boolean;
  createdAt: string;
  assigneeUserId: string | null;
  assigneeName: string | null;
  resolvedByUserId: string | null;
  resolvedByName: string | null;
};

export type AddCanvasCommentInput = {
  nodeId?: string | null;
  canvasX?: number;
  canvasY?: number;
  body: string;
  parentId?: string | null;
  assigneeUserId?: string | null;
};

export async function listCanvasComments(projectId: string): Promise<CanvasComment[]> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/comments`);
  const raw = value as { comments?: unknown };
  if (!Array.isArray(raw.comments)) return [];
  return raw.comments.map(parseComment);
}

export async function addCanvasComment(projectId: string, input: AddCanvasCommentInput): Promise<CanvasComment> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/comments`, {
    method: "POST",
    body: {
      nodeId: input.nodeId ?? null,
      canvasX: input.canvasX ?? 0,
      canvasY: input.canvasY ?? 0,
      body: input.body,
      parentId: input.parentId ?? null,
      assigneeUserId: input.assigneeUserId ?? null,
    },
  });
  return parseComment(value);
}

export async function assignCanvasComment(projectId: string, commentId: string, assigneeUserId: string | null): Promise<CanvasComment> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(commentId)}/assign`, {
    method: "POST",
    body: { assigneeUserId },
  });
  return parseComment(value);
}

export async function resolveCanvasComment(projectId: string, commentId: string): Promise<void> {
  await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(commentId)}/resolve`, { method: "POST", body: {} });
}

export async function reopenCanvasComment(projectId: string, commentId: string): Promise<void> {
  await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(commentId)}/reopen`, { method: "POST", body: {} });
}

function parseComment(value: unknown): CanvasComment {
  const raw = value as Record<string, unknown>;
  return {
    id: typeof raw.id === "string" ? raw.id : "",
    authorName: typeof raw.authorName === "string" ? raw.authorName : "",
    parentId: typeof raw.parentId === "string" ? raw.parentId : null,
    nodeId: typeof raw.nodeId === "string" ? raw.nodeId : null,
    canvasX: typeof raw.canvasX === "number" ? raw.canvasX : 0,
    canvasY: typeof raw.canvasY === "number" ? raw.canvasY : 0,
    body: typeof raw.body === "string" ? raw.body : "",
    resolved: raw.resolved === true,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    assigneeUserId: typeof raw.assigneeUserId === "string" ? raw.assigneeUserId : null,
    assigneeName: typeof raw.assigneeName === "string" ? raw.assigneeName : null,
    resolvedByUserId: typeof raw.resolvedByUserId === "string" ? raw.resolvedByUserId : null,
    resolvedByName: typeof raw.resolvedByName === "string" ? raw.resolvedByName : null,
  };
}

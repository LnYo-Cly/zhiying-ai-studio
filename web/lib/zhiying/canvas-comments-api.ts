import { api } from "@/lib/auth/auth-client";

/** 画布评论（P2）：异步留言锚定节点/坐标。 */

export type CanvasComment = {
  id: string;
  authorName: string;
  nodeId: string | null;
  canvasX: number;
  canvasY: number;
  body: string;
  resolved: boolean;
  createdAt: string;
};

export async function listCanvasComments(projectId: string): Promise<CanvasComment[]> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/comments`);
  const raw = value as { comments?: unknown };
  if (!Array.isArray(raw.comments)) return [];
  return raw.comments.map(parseComment);
}

export async function addCanvasComment(projectId: string, input: { nodeId?: string | null; canvasX: number; canvasY: number; body: string }): Promise<CanvasComment> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/comments`, {
    method: "POST",
    body: { nodeId: input.nodeId ?? null, canvasX: input.canvasX, canvasY: input.canvasY, body: input.body },
  });
  return parseComment(value);
}

export async function resolveCanvasComment(projectId: string, commentId: string): Promise<void> {
  await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(commentId)}/resolve`, { method: "POST", body: {} });
}

function parseComment(value: unknown): CanvasComment {
  const raw = value as Record<string, unknown>;
  return {
    id: typeof raw.id === "string" ? raw.id : "",
    authorName: typeof raw.authorName === "string" ? raw.authorName : "",
    nodeId: typeof raw.nodeId === "string" ? raw.nodeId : null,
    canvasX: typeof raw.canvasX === "number" ? raw.canvasX : 0,
    canvasY: typeof raw.canvasY === "number" ? raw.canvasY : 0,
    body: typeof raw.body === "string" ? raw.body : "",
    resolved: raw.resolved === true,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
  };
}

import { api } from "@/lib/auth/auth-client";

/** 协作 P0：项目成员管理 API（对应后端 /api/v1/projects/{id}/members）。 */

export const PROJECT_MEMBER_LIST_SCHEMA = "project-member-list.v1" as const;

export type ProjectRole = "owner" | "editor" | "viewer";

export type ProjectMember = {
  userId: string;
  email: string;
  displayName: string;
  role: ProjectRole;
  createdAt: string;
};

export type ProjectMemberList = {
  projectId: string;
  members: ProjectMember[];
};

export async function loadProjectMembers(projectId: string): Promise<ProjectMemberList> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/members`);
  return parseMemberList(value);
}

export async function addProjectMember(projectId: string, email: string, role: "editor" | "viewer"): Promise<ProjectMember> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/members`, {
    method: "POST",
    body: { email, role },
  });
  return parseMember(value);
}

export async function updateProjectMemberRole(projectId: string, userId: string, role: "editor" | "viewer"): Promise<ProjectMember> {
  const value = await api<unknown>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
    { method: "PATCH", body: { role } },
  );
  return parseMember(value);
}

export async function removeProjectMember(projectId: string, userId: string): Promise<void> {
  await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`, {
    method: "DELETE",
  });
}

/** 从成员列表推导当前用户角色；拿不到列表（无权限/离线）返回 null，由调用方按未定态处理。 */
export function roleOfUser(list: ProjectMemberList | null, userId: string | undefined): ProjectRole | null {
  if (!list || !userId) return null;
  return list.members.find((member) => member.userId === userId)?.role ?? null;
}

function parseMemberList(value: unknown): ProjectMemberList {
  const raw = value as { projectId?: unknown; members?: unknown };
  if (typeof raw.projectId !== "string" || !Array.isArray(raw.members)) {
    throw new Error("成员列表响应格式不正确");
  }
  return { projectId: raw.projectId, members: raw.members.map(parseMember) };
}

function parseMember(value: unknown): ProjectMember {
  const raw = value as Record<string, unknown>;
  if (typeof raw.userId !== "string" || typeof raw.role !== "string") {
    throw new Error("成员响应格式不正确");
  }
  return {
    userId: raw.userId,
    email: typeof raw.email === "string" ? raw.email : "",
    displayName: typeof raw.displayName === "string" ? raw.displayName : "",
    role: parseRole(raw.role),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
  };
}

function parseRole(value: string): ProjectRole {
  return value === "owner" || value === "viewer" ? value : "editor";
}

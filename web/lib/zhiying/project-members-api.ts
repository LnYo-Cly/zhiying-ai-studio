import { api } from "@/lib/auth/auth-client";

/** 协作 P0：项目成员管理 API（对应后端 /api/v1/projects/{id}/members）。 */

export const PROJECT_MEMBER_LIST_SCHEMA = "project-member-list.v1" as const;

export type ProjectRole = "owner" | "editor" | "viewer";

/** C3：项目级高成本动作策略，只约束 editor；owner 恒可、viewer 仍只读。 */
export type ProjectActionPolicy = {
  editorCanApproveAgent: boolean;
  editorCanGenerateVideo: boolean;
};

/** 缺失/未知字段默认放行：与后端存量项目列默认 true 一致。 */
export const DEFAULT_PROJECT_ACTION_POLICY: ProjectActionPolicy = {
  editorCanApproveAgent: true,
  editorCanGenerateVideo: true,
};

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
  policy: ProjectActionPolicy;
};

export async function loadProjectMembers(projectId: string): Promise<ProjectMemberList> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/members`);
  return parseMemberList(value);
}

/** 仅 owner 可写；支持部分字段（未提供的字段保持服务端当前值）。 */
export async function updateProjectActionPolicy(
  projectId: string,
  patch: Partial<ProjectActionPolicy>,
): Promise<ProjectActionPolicy> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/members/policy`, {
    method: "PATCH",
    body: patch,
  });
  return parsePolicy(value);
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

/** 受限 editor 不能批准 Agent 操作（owner 恒可、角色未知交给后端 403 兜底）。 */
export function agentApprovalRestricted(role: ProjectRole | null, policy: ProjectActionPolicy): boolean {
  return role === "editor" && !policy.editorCanApproveAgent;
}

/** 受限 editor 不能触发视频生成；图片/文本/音频等日常生成不受影响。 */
export function videoGenerationRestricted(role: ProjectRole | null, policy: ProjectActionPolicy): boolean {
  return role === "editor" && !policy.editorCanGenerateVideo;
}

function parseMemberList(value: unknown): ProjectMemberList {
  const raw = value as { projectId?: unknown; members?: unknown; policy?: unknown };
  if (typeof raw.projectId !== "string" || !Array.isArray(raw.members)) {
    throw new Error("成员列表响应格式不正确");
  }
  return { projectId: raw.projectId, members: raw.members.map(parseMember), policy: parsePolicy(raw.policy) };
}

function parsePolicy(value: unknown): ProjectActionPolicy {
  const raw = (value ?? {}) as Record<string, unknown>;
  return {
    editorCanApproveAgent: typeof raw.editorCanApproveAgent === "boolean"
      ? raw.editorCanApproveAgent : DEFAULT_PROJECT_ACTION_POLICY.editorCanApproveAgent,
    editorCanGenerateVideo: typeof raw.editorCanGenerateVideo === "boolean"
      ? raw.editorCanGenerateVideo : DEFAULT_PROJECT_ACTION_POLICY.editorCanGenerateVideo,
  };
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

import { api, type AuthError } from "@/lib/auth/auth-client";
import {
  parseWorkflow,
  type WorkflowDocument,
} from "@/lib/zhiying/workflow-model";
import {
  parseWorldbook,
  type WorldbookDocument,
} from "@/lib/zhiying/worldbook-model";

export const PROJECT_WORKSPACE_SCHEMA = "workspace-document.v1" as const;

export type ProjectWorkspace = {
  schemaVersion: typeof PROJECT_WORKSPACE_SCHEMA;
  projectId: string;
  revision: number;
  workflow: WorkflowDocument;
  worldbook: WorldbookDocument;
  updatedAt: string;
};

export type CanvasProject = {
  projectId: string;
  title: string;
};

export async function createCanvasProject(title: string): Promise<CanvasProject> {
  const value = await api<unknown>("/api/v1/projects", {
    method: "POST",
    body: { title },
  });
  return parseCanvasProject(value);
}

export async function loadProjectWorkspace(projectId: string): Promise<ProjectWorkspace> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/workspace`);
  return parseProjectWorkspace(value);
}

/** 协作 P0：轻量版本号探测（不拉文档），「他人正在编辑」提示的轮询源。 */
export type WorkspaceRevision = {
  revision: number;
  updatedByName: string | null;
};

export async function loadWorkspaceRevision(projectId: string): Promise<WorkspaceRevision> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/workspace/revision`);
  const raw = value as { revision?: unknown; updatedByName?: unknown };
  if (typeof raw.revision !== "number") throw new Error("版本号响应格式不正确");
  return {
    revision: raw.revision,
    updatedByName: typeof raw.updatedByName === "string" && raw.updatedByName ? raw.updatedByName : null,
  };
}

export async function saveProjectWorkspace(
  projectId: string,
  expectedRevision: number,
  workflow: WorkflowDocument,
  worldbook: WorldbookDocument,
): Promise<ProjectWorkspace> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/workspace`, {
    method: "PUT",
    body: {
      schemaVersion: PROJECT_WORKSPACE_SCHEMA,
      expectedRevision,
      workflow,
      worldbook,
    },
  });
  return parseProjectWorkspace(value);
}

export function isWorkspaceMissing(error: unknown) {
  const authError = error as AuthError | undefined;
  return authError?.status === 404 && authError.code === "workspace_not_found";
}

export function isWorkspaceConflict(error: unknown) {
  const authError = error as AuthError | undefined;
  return authError?.status === 409 && authError.code === "workspace_conflict";
}

export function parseProjectWorkspace(value: unknown): ProjectWorkspace {
  if (!isRecord(value)
    || value.schemaVersion !== PROJECT_WORKSPACE_SCHEMA
    || typeof value.projectId !== "string"
    || typeof value.revision !== "number"
    || !Number.isInteger(value.revision)
    || value.revision < 1
    || typeof value.updatedAt !== "string") {
    throw new Error("项目工作区响应格式无效。");
  }

  const workflow = parseWorkflow(stringify(value.workflow));
  const worldbook = parseWorldbook(stringify(value.worldbook));
  if (!workflow || !worldbook || workflow.projectId !== value.projectId || worldbook.projectId !== value.projectId) {
    throw new Error("项目工作区内容与项目不匹配。");
  }

  return {
    schemaVersion: PROJECT_WORKSPACE_SCHEMA,
    projectId: value.projectId,
    revision: value.revision,
    workflow,
    worldbook,
    updatedAt: value.updatedAt,
  };
}

export function parseCanvasProject(value: unknown): CanvasProject {
  if (!isRecord(value)
    || value.schemaVersion !== "project.v1"
    || typeof value.projectId !== "string"
    || !value.projectId.trim()
    || typeof value.title !== "string") {
    throw new Error("项目响应格式无效。");
  }

  return { projectId: value.projectId, title: value.title };
}

function stringify(value: unknown) {
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

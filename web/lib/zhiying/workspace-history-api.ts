import { api } from "@/lib/auth/auth-client";
import type { WorkflowNode } from "./workflow-types";

/** 版本历史（P2）：op_log 时间点浏览 + 任意 seq 快照重建（只读）。 */

export type HistoryEntry = { seq: number; actorId: string; summary: string };

/**
 * 快照节点是某 seq 时刻的序列化 WorkflowNode；kind 放宽为 string——
 * 旧 schema 可能含当前版本已移除的 kind，回画布入口按模板表再判可用性。
 */
export type HistorySnapshotNode = Omit<WorkflowNode, "kind"> & { kind: string };

export type HistorySnapshot = {
  seq: number;
  revision: number;
  nodeCount: number;
  workflow: { nodes?: HistorySnapshotNode[]; title?: string } | null;
};

export async function listWorkspaceHistory(projectId: string): Promise<HistoryEntry[]> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/workspace/history`);
  const raw = value as { entries?: unknown };
  if (!Array.isArray(raw.entries)) return [];
  return raw.entries.map((entry) => {
    const item = entry as Record<string, unknown>;
    return {
      seq: typeof item.seq === "number" ? item.seq : 0,
      actorId: typeof item.actorId === "string" ? item.actorId : "",
      summary: typeof item.summary === "string" ? item.summary : "",
    };
  });
}

export async function loadHistorySnapshot(projectId: string, seq: number): Promise<HistorySnapshot> {
  const value = await api<unknown>(`/api/v1/projects/${encodeURIComponent(projectId)}/workspace/history/${seq}`);
  const raw = value as Record<string, unknown>;
  return {
    seq: typeof raw.seq === "number" ? raw.seq : seq,
    revision: typeof raw.revision === "number" ? raw.revision : 0,
    nodeCount: typeof raw.nodeCount === "number" ? raw.nodeCount : 0,
    workflow: (raw.workflow as HistorySnapshot["workflow"]) ?? null,
  };
}

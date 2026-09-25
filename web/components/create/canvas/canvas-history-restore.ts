import {
  addWorkflowNode,
  getWorkflowNodeTemplate,
  type WorkflowDocument,
  type WorkflowNodeId,
  type WorkflowNodeKind,
  type WorkflowPoint,
} from "@/lib/zhiying/workflow-model";
import type { HistorySnapshotNode } from "@/lib/zhiying/workspace-history-api";

/** 可回画布的 kind：模板表本就不含 start/end 系统锚点。 */
type RestorableKind = Exclude<WorkflowNodeKind, "start" | "end">;

/** 历史节点能否回画布：模板仍存在且不是 start/end 系统锚点（锚点不可再生第二份）。 */
export function isRestorableHistoryNode(node: HistorySnapshotNode): boolean {
  if (node.kind === "start" || node.kind === "end") return false;
  return getWorkflowNodeTemplate(node.kind as RestorableKind) != null;
}

/**
 * G4「回画布」：把快照时刻的节点克隆为新节点，落在视口中心（box 居中，
 * 碰撞时沿用 addWorkflowNode 的阶梯错位）。不沿用原 id/连线/locked——
 * 历史快照是只读副本，回画布产物是当前画布的普通新节点。
 * 返回 null 表示该 kind 已不可用（isRestorableHistoryNode 为 false）。
 */
export function restoreHistoryNodeToCanvas(
  workflow: WorkflowDocument,
  node: HistorySnapshotNode,
  center: WorkflowPoint,
): { workflow: WorkflowDocument; nodeId: WorkflowNodeId } | null {
  if (!isRestorableHistoryNode(node)) return null;
  const kind = node.kind as RestorableKind;
  const template = getWorkflowNodeTemplate(kind);
  const position = { x: center.x - (template?.box.width ?? 0) / 2, y: center.y - (template?.box.height ?? 0) / 2 };
  const inserted = addWorkflowNode(workflow, kind, position, {
    title: node.title,
    subtitle: node.subtitle,
    summary: node.summary,
    detail: node.detail,
    tags: node.tags,
    metrics: node.metrics,
    preview: node.preview,
    config: node.config ? { ...node.config } : undefined,
    // 快照里的 generating 已是死状态（submission 早断），回画布归位为 default。
    status: node.status === "generating" ? "default" : node.status,
    content: node.content,
  });
  if (!inserted.nodeId) return null;
  return { workflow: inserted.workflow, nodeId: inserted.nodeId };
}

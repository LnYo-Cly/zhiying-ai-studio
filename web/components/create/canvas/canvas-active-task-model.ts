import type { WorkflowDocument, WorkflowNode } from "@/lib/zhiying/workflow-model";
import { readBatchTable, summarizeBatch } from "@/lib/zhiying/batch-table-node";

/** 进行中状态取 content.status（applyComposerSubmission 写入的 submission 真值）。 */
export type ActiveTaskStatus = "queued" | "running";

export interface ActiveTask {
  nodeId: WorkflowNode["id"];
  title: string;
  /** 节点类型中文名（图片/视频/音频/文本…）。 */
  kindLabel: string;
  status: ActiveTaskStatus;
  statusLabel: string;
  progress: number;
  submissionId: string;
  /** 画布首次观察到该 submission 起的等待时长；文档不存提交时间戳，重载后从 0 起算。 */
  waitedMs: number;
  /** 取消走哪个通道：单节点生成派发画布取消事件，批量表派发 batch-table cancel 意图。 */
  cancelKind?: "submission" | "batch-table";
}

const KIND_LABEL: Partial<Record<WorkflowNode["kind"], string>> = {
  image: "图片", video: "视频", audio: "音频", text: "文本", "batch-table": "批量表", "smart-clip": "成片",
};

const STATUS_RANK: Record<ActiveTaskStatus, number> = { running: 0, queued: 1 };

type ActiveFields = {
  submissionId: string;
  status: ActiveTaskStatus;
  progress: number;
  statusLabel: string;
  cancelKind?: "batch-table";
};

/** 与 use-workspace-generation-poller 同一判据：节点 generating + content.submissionId。
 *  node.status 是画布唯一的「在转」信号（取消回写只改它），content.status 只是文案来源。 */
function activeFieldsOf(node: WorkflowNode): ActiveFields | null {
  if (node.status !== "generating") return null;
  const content = node.content;
  if (!content || !("submissionId" in content)) return null;
  const submissionId = content.submissionId;
  if (typeof submissionId !== "string" || !submissionId) return null;
  const raw = content as { status?: unknown; progress?: unknown };
  const progress = typeof raw.progress === "number" && Number.isFinite(raw.progress)
    ? Math.min(100, Math.max(0, Math.round(raw.progress)))
    : 0;
  const status: ActiveTaskStatus = raw.status === "queued" ? "queued" : "running";
  return { submissionId, status, progress, statusLabel: status === "queued" ? "排队中" : "生成中" };
}

/**
 * 批量表（batch-table）不看 node.status：批次是行级状态机，queued/running 行本身就是活跃信号。
 * submissionId 取本轮活跃行集合键——重新发起批量运行时活跃行集合变化即换键，等待时长从 0 重算。
 */
function batchFieldsOf(node: WorkflowNode): ActiveFields | null {
  if (node.kind !== "batch-table") return null;
  const data = readBatchTable(node);
  const summary = summarizeBatch(data);
  if (summary.running + summary.queued <= 0) return null;
  const activeRowIds = data.rows
    .filter((row) => row.status === "running" || row.status === "queued")
    .map((row) => row.id);
  const done = summary.succeeded + summary.failed;
  const totalActive = summary.running + summary.queued + done;
  const status: ActiveTaskStatus = summary.running > 0 ? "running" : "queued";
  return {
    submissionId: `batch:${node.id}:${activeRowIds.join(",")}`,
    status,
    progress: Math.round((done / Math.max(1, totalActive)) * 100),
    statusLabel: `${status === "running" ? "生成中" : "排队中"} (${done}/${totalActive})`,
    cancelKind: "batch-table",
  };
}

/** 从 workflow.nodes 派生本画布进行中任务：进行中在前、同状态按进度降序、同序保持文档顺序。 */
export function deriveActiveTasks(
  workflow: WorkflowDocument,
  now: number,
  startedAtBySubmissionId?: ReadonlyMap<string, number>,
): ActiveTask[] {
  return workflow.nodes.flatMap((node, index) => {
    const active = activeFieldsOf(node) ?? batchFieldsOf(node);
    if (!active) return [];
    const startedAt = startedAtBySubmissionId?.get(active.submissionId) ?? now;
    return [{
      nodeId: node.id,
      title: node.title || node.subtitle || "未命名节点",
      kindLabel: KIND_LABEL[node.kind] ?? node.kind,
      status: active.status,
      statusLabel: active.statusLabel,
      progress: active.progress,
      submissionId: active.submissionId,
      waitedMs: Math.max(0, now - startedAt),
      ...(active.cancelKind ? { cancelKind: active.cancelKind } : {}),
      order: index,
    }];
  }).sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]
    || b.progress - a.progress
    || a.order - b.order)
    .map(({ order: _order, ...task }) => task);
}

export function formatWaitDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours) return `${hours}小时${minutes}分`;
  if (minutes) return `${minutes}分${seconds}秒`;
  return `${seconds}秒`;
}

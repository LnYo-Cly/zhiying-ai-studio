/**
 * C4 镜头认领：四态制作进度与成员指派存 `WorkflowNode.config.shotClaim`（纯 JSON）。
 * 写回走 setWorkflowSynced —— workflow-diff 对节点顶层 key（含 /config）生成
 * `{ op: "prop-patch", pointer: "/config" }`，因此无需新表即获得实时协作、持久化与撤销栈。
 */
import type { Dispatch, SetStateAction } from "react";
import { isRetiredNodeKind, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId } from "./workflow-model";

export const SHOT_PROGRESS_STATUSES = ["todo", "in_progress", "review", "done"] as const;

export type ShotProgressStatus = (typeof SHOT_PROGRESS_STATUSES)[number];

export const SHOT_PROGRESS_LABELS: Record<ShotProgressStatus, string> = {
  todo: "待制作",
  in_progress: "制作中",
  review: "待审阅",
  done: "已完成",
};

export type ShotClaim = {
  assigneeId?: string;
  assigneeName?: string;
  status: ShotProgressStatus;
  updatedAt?: string;
};

export type ShotClaimPatch = {
  assigneeId?: string | null;
  assigneeName?: string | null;
  status?: ShotProgressStatus;
};

/** 认领人最小身份（登录用户或本地默认操作者）。 */
export type ShotClaimUser = { userId: string; displayName?: string; email?: string };

export type ShotClaimFilter = {
  owner: "all" | "mine" | "unclaimed";
  status: "all" | ShotProgressStatus;
};

export type ShotClaimSummary = {
  totalNodes: number;
  claimedNodes: number;
  mineNodes: number;
  byStatus: Record<ShotProgressStatus, number>;
};

/** 纯容器/导演台不是「镜头」：右键菜单与故事板不给认领入口。 */
const NON_CLAIMABLE_NODE_KINDS = new Set(["frame", "director"]);

export function readShotClaim(node: WorkflowNode | undefined): ShotClaim | null {
  const raw = (node?.config as Record<string, unknown> | undefined)?.shotClaim;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const assigneeId = trimmed(record.assigneeId);
  const status = isShotProgressStatus(record.status) ? record.status : "todo";
  // 空认领（无指派人 + 待制作）等同于未认领，避免文档里留噪音键。
  if (!assigneeId && status === "todo") return null;
  const assigneeName = trimmed(record.assigneeName);
  const updatedAt = trimmed(record.updatedAt);
  return {
    ...(assigneeId ? { assigneeId } : {}),
    ...(assigneeName ? { assigneeName } : {}),
    status,
    ...(updatedAt ? { updatedAt } : {}),
  };
}

/** 锁定/退役节点是不可写边界：返回原引用，调用方据此跳过撤销快照。 */
export function applyShotClaimPatch(
  workflow: WorkflowDocument,
  nodeId: WorkflowNodeId,
  patch: ShotClaimPatch,
): WorkflowDocument {
  const target = workflow.nodes.find((node) => node.id === nodeId);
  if (!target || isRetiredNodeKind(target.kind) || target.locked === true) return workflow;

  const current = readShotClaim(target);
  const assigneeId = patch.assigneeId === undefined ? current?.assigneeId : patch.assigneeId ?? undefined;
  const assigneeName = patch.assigneeId === null
    ? undefined
    : patch.assigneeName === undefined ? current?.assigneeName : patch.assigneeName ?? undefined;
  const status = patch.status ?? current?.status ?? "todo";
  const updatedAt = new Date().toISOString();
  const claim: ShotClaim | null = assigneeId || status !== "todo"
    ? { ...(assigneeId ? { assigneeId, ...(assigneeName ? { assigneeName } : {}) } : {}), status, updatedAt }
    : null;

  return {
    ...workflow,
    updatedAt,
    nodes: workflow.nodes.map((node) => (node.id === nodeId ? { ...node, config: withShotClaim(node.config, claim) } : node)),
  };
}

/** 一键认领：未指派时设为自己，`todo` 自动推进为 `in_progress`。 */
export function takeShotClaimPatch(claim: ShotClaim | null | undefined, user: ShotClaimUser): ShotClaimPatch {
  const assigneeName = user.displayName || user.email || undefined;
  return {
    assigneeId: user.userId,
    ...(assigneeName ? { assigneeName } : {}),
    ...((claim?.status ?? "todo") === "todo" ? { status: "in_progress" as const } : {}),
  };
}

export function canClaimShotNode(node: WorkflowNode | undefined): boolean {
  if (!node || isRetiredNodeKind(node.kind)) return false;
  return !NON_CLAIMABLE_NODE_KINDS.has(node.kind) && node.locked !== true;
}

/** 按唯一 nodeId 去重统计：同一节点的多张副本图片只算一个镜头。 */
export function summarizeShotClaims(
  items: readonly { nodeId: WorkflowNodeId; shotClaim?: ShotClaim | null }[],
  currentUserId?: string,
): ShotClaimSummary {
  const byNode = new Map<WorkflowNodeId, ShotClaim | null>();
  for (const item of items) if (!byNode.has(item.nodeId)) byNode.set(item.nodeId, item.shotClaim ?? null);

  const byStatus: Record<ShotProgressStatus, number> = { todo: 0, in_progress: 0, review: 0, done: 0 };
  let claimedNodes = 0;
  let mineNodes = 0;
  for (const claim of byNode.values()) {
    byStatus[claim?.status ?? "todo"] += 1;
    if (!claim) continue;
    claimedNodes += 1;
    if (currentUserId && claim.assigneeId === currentUserId) mineNodes += 1;
  }
  return { totalNodes: byNode.size, claimedNodes, mineNodes, byStatus };
}

export function matchesShotClaimFilter(
  claim: ShotClaim | null | undefined,
  filter: ShotClaimFilter,
  currentUserId?: string,
): boolean {
  if (filter.status !== "all" && (claim?.status ?? "todo") !== filter.status) return false;
  if (filter.owner === "mine") return Boolean(currentUserId) && claim?.assigneeId === currentUserId;
  if (filter.owner === "unclaimed") return !claim?.assigneeId;
  return true;
}

// ---- 全局写回通道（画布右键菜单等无 reducer props 的入口，对齐 canvas-node-data） ----

export const SHOT_CLAIM_PATCH_EVENT = "zhiying:shot-claim-patch";

export type ShotClaimPatchDetail = { nodeId: WorkflowNodeId; patch: ShotClaimPatch };

export function dispatchShotClaimPatch(nodeId: WorkflowNodeId, patch: ShotClaimPatch): void {
  window.dispatchEvent(new CustomEvent<ShotClaimPatchDetail>(SHOT_CLAIM_PATCH_EVENT, { detail: { nodeId, patch } }));
}

export function attachShotClaimPatchListener(args: {
  getWorkflow: () => WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  pushCanvasSnapshot?: (label?: string) => void;
}) {
  const onPatch = (event: Event) => {
    const detail = (event as CustomEvent<ShotClaimPatchDetail>).detail;
    if (!detail?.nodeId || !detail.patch) return;
    const target = args.getWorkflow().nodes.find((node) => node.id === detail.nodeId);
    if (!target || target.locked === true) return;
    args.pushCanvasSnapshot?.("更新镜头认领");
    args.setWorkflow((current) => applyShotClaimPatch(current, detail.nodeId, detail.patch));
  };
  window.addEventListener(SHOT_CLAIM_PATCH_EVENT, onPatch);
  return () => window.removeEventListener(SHOT_CLAIM_PATCH_EVENT, onPatch);
}

function withShotClaim(config: WorkflowNode["config"], claim: ShotClaim | null): WorkflowNode["config"] {
  const next = { ...config } as Record<string, unknown>;
  if (claim) next.shotClaim = claim;
  else delete next.shotClaim;
  return next as WorkflowNode["config"];
}

function isShotProgressStatus(value: unknown): value is ShotProgressStatus {
  return typeof value === "string" && (SHOT_PROGRESS_STATUSES as readonly string[]).includes(value);
}

function trimmed(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

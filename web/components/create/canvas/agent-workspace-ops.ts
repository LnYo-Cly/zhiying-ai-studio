import { addWorkflowNode, getWorkflowNode, removeWorkflowNode, type WorkflowEdgeKind, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getSpawnPosition } from "@/components/create/canvas/canvas-utils";
import type { AgentOperation } from "@/lib/zhiying/agent-operation-model";
import type { WorkspaceOp, WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";
import type { WorldbookEntry, WorldbookEntryKind } from "@/lib/zhiying/worldbook-model";
import { isTimelineAgentOpKind, planTimelineWorkspaceOp } from "@/lib/zhiying/agent-timeline-ops";
import type { TimelineProject } from "@/components/canvas/script/smart-clip/timeline-model";

const WORLDBOOK_ENTRY_KINDS = new Set<string>(["character", "scene", "relationship", "rule", "timeline"]);

/** 模型给的 entry 缺省补齐为合法 WorldbookEntry；kind 越界归入 rule（最保守的可注入约束类型）。 */
function worldbookEntryFromPayload(raw: Record<string, unknown>, fallbackId: string): WorldbookEntry {
  const text = (key: string) => typeof raw[key] === "string" ? String(raw[key]).trim() : "";
  const kind = WORLDBOOK_ENTRY_KINDS.has(text("kind")) ? text("kind") as WorldbookEntryKind : "rule";
  return {
    id: text("id") || fallbackId,
    kind,
    title: text("title") || "未命名条目",
    summary: text("summary"),
    details: text("details"),
    tags: Array.isArray(raw.tags) ? raw.tags.filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0).map((tag) => tag.trim()) : [],
    hard: raw.hard === true || kind === "rule",
    updatedAt: new Date().toISOString(),
  };
}

/** 应用后的选中语义：added=选中新插入节点；clear=清空；set=选中指定节点（select-nodes）。 */
export type AgentPlannedSelection =
  | { kind: "added"; index: number }
  | { kind: "clear" }
  | { kind: "set"; nodeId: WorkflowNodeId };

export function buildWorkspaceOpsFromAgent(operations: AgentOperation[], current: WorkspaceSnapshot, selectedNodeId: WorkflowNodeId | null, readString: (value: unknown) => string) {
  const ops: WorkspaceOp[] = [];
  const touchedNodeIds = new Set<WorkflowNodeId>();
  let selection: AgentPlannedSelection | undefined;
  let addedCount = 0;
  let working = current.workflow;
  let lastInserted: WorkflowNode | undefined;
  // timeline.* 词表：同批次连击同一 smart-clip 节点时按序接续工程快照。
  // 被跳过的 timeline op（未知节点/非法参数/模型拒写）计入 skipped 并记 kind，
  // 审批投递时随回执落库（agent_approval_resolution + trace span output）。
  const timelineWorking = new Map<WorkflowNodeId, TimelineProject>();
  let skipped = 0;
  const skippedKinds: string[] = [];
  for (const operation of operations) {
    if (isTimelineAgentOpKind(operation.kind)) {
      const plannedOp = planTimelineWorkspaceOp(operation, working, timelineWorking);
      if (!plannedOp) { skipped += 1; skippedKinds.push(operation.kind); continue; }
      ops.push(plannedOp.op);
      touchedNodeIds.add(plannedOp.nodeId);
      continue;
    }
    if (operation.kind === "add-node" && operation.nodeKind) {
      const anchor = selectedNodeId ? getWorkflowNode(working, selectedNodeId) : undefined;
      const position = getSpawnPosition(operation.nodeKind, lastInserted ?? anchor, working);
      const title = readString(operation.payload?.title);
      ops.push({ kind: "add-node", nodeKind: operation.nodeKind, position, connectFromNodeId: anchor?.id, title, status: "default" });
      const inserted = addWorkflowNode(working, operation.nodeKind, position, { connectFromNodeId: anchor?.id, title, status: "default" });
      working = inserted.workflow; lastInserted = inserted.nodeId ? getWorkflowNode(working, inserted.nodeId) : undefined; selection = { kind: "added", index: addedCount++ }; if (anchor?.id) touchedNodeIds.add(anchor.id);
    } else if (operation.kind === "delete-node" && operation.targetNodeId) {
      ops.push({ kind: "delete-node", nodeId: operation.targetNodeId }); touchedNodeIds.add(operation.targetNodeId); working = removeWorkflowNode(working, operation.targetNodeId); selection = { kind: "clear" };
    } else if (operation.kind === "update-node" && operation.targetNodeId) {
      ops.push({ kind: "update-node", nodeId: operation.targetNodeId, status: typeof operation.payload?.status === "string" ? operation.payload.status as WorkflowNode["status"] : "active", title: readString(operation.payload?.title), summary: readString(operation.payload?.summary) }); touchedNodeIds.add(operation.targetNodeId);
    } else if (operation.kind === "connect-nodes" && operation.sourceNodeId && operation.targetNodeId) {
      // 与人手拖线同一语义：connectWorkflowNodes 幂等（重边/非法端点 no-op）。
      const edgeKind = typeof operation.payload?.edgeKind === "string" ? operation.payload.edgeKind as WorkflowEdgeKind : undefined;
      ops.push({ kind: "connect-nodes", sourceNodeId: operation.sourceNodeId, targetNodeId: operation.targetNodeId, edgeKind });
      touchedNodeIds.add(operation.sourceNodeId); touchedNodeIds.add(operation.targetNodeId);
    } else if (operation.kind === "select-nodes" && operation.targetNodeId) {
      selection = { kind: "set", nodeId: operation.targetNodeId }; touchedNodeIds.add(operation.targetNodeId);
    } else if (operation.kind === "upsert-worldbook-entry" && operation.payload?.entry && typeof operation.payload.entry === "object") {
      ops.push({ kind: "upsert-worldbook-entry", entry: worldbookEntryFromPayload(operation.payload.entry as Record<string, unknown>, `world_agent_${Date.now()}_${ops.length}`) });
    } else if (operation.kind === "generate-video") {
      const video = working.nodes.find((node) => node.kind === "video"); if (video) { ops.push({ kind: "update-node", nodeId: video.id, status: "generating" }); touchedNodeIds.add(video.id); }
    }
  }
  return { ops, touchedNodeIds, selection, skipped, skippedKinds };
}

import { addWorkflowNode, getWorkflowNode, removeWorkflowNode, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getSpawnPosition } from "@/components/create/canvas/canvas-utils";
import type { AgentOperation } from "@/lib/zhiying/agent-operation-model";
import type { WorkspaceOp, WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";

export function buildWorkspaceOpsFromAgent(operations: AgentOperation[], current: WorkspaceSnapshot, selectedNodeId: WorkflowNodeId | null, readString: (value: unknown) => string) {
  const ops: WorkspaceOp[] = [];
  const touchedNodeIds = new Set<WorkflowNodeId>();
  let selection: { kind: "added"; index: number } | { kind: "clear" } | undefined;
  let addedCount = 0;
  let working = current.workflow;
  let lastInserted: WorkflowNode | undefined;
  for (const operation of operations) {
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
    } else if (operation.kind === "generate-video") {
      const video = working.nodes.find((node) => node.kind === "video"); if (video) { ops.push({ kind: "update-node", nodeId: video.id, status: "generating" }); touchedNodeIds.add(video.id); }
    }
  }
  return { ops, touchedNodeIds, selection };
}

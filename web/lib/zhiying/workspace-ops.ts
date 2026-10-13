/**
 * Shared workspace write surface: human canvas edits and Agent/opening apply
 * the same ops against { workflow, worldbook }. Strong undo = restore snapshot.
 */

import {
  addWorkflowNode,
  connectWorkflowNodes,
  getWorkflowEdge,
  getWorkflowNode,
  removeWorkflowEdge,
  removeWorkflowNode,
  type NodeContent,
  type WorkflowDocument,
  type WorkflowEdgeId,
  type WorkflowEdgeKind,
  type WorkflowNodeId,
  type WorkflowNodeKind,
  type WorkflowNodeStatus,
  type WorkflowPoint,
} from "./workflow-model";
import type { WorldbookDocument, WorldbookEntry } from "./worldbook-model";

export type WorkspaceSnapshot = {
  workflow: WorkflowDocument;
  worldbook: WorldbookDocument;
};

export type WorkspaceOp =
  | {
      kind: "add-node";
      nodeKind: WorkflowNodeKind;
      position: WorkflowPoint;
      /** W2b：规划期预铸 id——批次内后续 op（连线/选中）可稳定引用该实体。 */
      nodeId?: WorkflowNodeId;
      connectFromNodeId?: WorkflowNodeId;
      title?: string;
      status?: WorkflowNodeStatus;
      config?: Record<string, string | number | boolean | string[]>;
    }
  | {
      kind: "delete-node";
      nodeId: WorkflowNodeId;
    }
  | {
      kind: "update-node";
      nodeId: WorkflowNodeId;
      status?: WorkflowNodeStatus;
      title?: string;
      summary?: string;
      detail?: string;
      config?: Record<string, string | number | boolean | string[]>;
      /** 节点 content 整体写回（agent 时间线桥把剪辑工程写进 smart-clip.content.timeline）。 */
      content?: NodeContent;
    }
  | {
      kind: "connect-nodes";
      sourceNodeId: WorkflowNodeId;
      targetNodeId: WorkflowNodeId;
      edgeKind?: WorkflowEdgeKind;
    }
  | {
      kind: "reconnect-edge";
      edgeId: WorkflowEdgeId;
      sourceNodeId?: WorkflowNodeId;
      targetNodeId?: WorkflowNodeId;
      edgeKind?: WorkflowEdgeKind;
    }
  | {
      kind: "upsert-worldbook-entry";
      entry: WorldbookEntry;
    }
  | {
      kind: "replace-workspace";
      workflow: WorkflowDocument;
      worldbook: WorldbookDocument;
    };

export function applyWorkspaceOps(
  snapshot: WorkspaceSnapshot,
  ops: readonly WorkspaceOp[],
): WorkspaceSnapshot {
  let next: WorkspaceSnapshot = snapshot;
  for (const op of ops) {
    next = applyOne(next, op);
  }
  return next;
}

function applyOne(snapshot: WorkspaceSnapshot, op: WorkspaceOp): WorkspaceSnapshot {
  switch (op.kind) {
    case "replace-workspace":
      return { workflow: op.workflow, worldbook: op.worldbook };

    case "add-node": {
      const inserted = addWorkflowNode(snapshot.workflow, op.nodeKind, op.position, {
        nodeId: op.nodeId,
        connectFromNodeId: op.connectFromNodeId,
        title: op.title,
        status: op.status,
        config: op.config,
      });
      return { ...snapshot, workflow: inserted.workflow };
    }

    case "delete-node":
      return {
        ...snapshot,
        workflow: removeWorkflowNode(snapshot.workflow, op.nodeId),
      };

    case "update-node": {
      const target = getWorkflowNode(snapshot.workflow, op.nodeId);
      if (!target) return snapshot;
      return {
        ...snapshot,
        workflow: {
          ...snapshot.workflow,
          updatedAt: new Date().toISOString(),
          nodes: snapshot.workflow.nodes.map((node) => {
            if (node.id !== op.nodeId) return node;
            return {
              ...node,
              ...(op.status !== undefined ? { status: op.status } : {}),
              ...(op.title !== undefined ? { title: op.title } : {}),
              ...(op.summary !== undefined ? { summary: op.summary } : {}),
              ...(op.detail !== undefined ? { detail: op.detail } : {}),
              ...(op.config !== undefined ? { config: { ...node.config, ...op.config } } : {}),
              ...(op.content !== undefined ? { content: op.content } : {}),
            };
          }),
        },
      };
    }

    case "connect-nodes": {
      const connected = connectWorkflowNodes(snapshot.workflow, op.sourceNodeId, op.targetNodeId, op.edgeKind);
      return { ...snapshot, workflow: connected.workflow };
    }

    case "reconnect-edge": {
      const edge = getWorkflowEdge(snapshot.workflow, op.edgeId);
      if (!edge) return snapshot;
      // Drop old edge, reconnect with optional new endpoints.
      const workflow = removeWorkflowEdge(snapshot.workflow, op.edgeId);
      const sourceId = op.sourceNodeId ?? edge.source.nodeId;
      const targetId = op.targetNodeId ?? edge.target.nodeId;
      const connected = connectWorkflowNodes(workflow, sourceId, targetId, op.edgeKind ?? edge.kind);
      return { ...snapshot, workflow: connected.workflow };
    }

    case "upsert-worldbook-entry": {
      const exists = snapshot.worldbook.entries.some((entry) => entry.id === op.entry.id);
      const entries = exists
        ? snapshot.worldbook.entries.map((entry) => (entry.id === op.entry.id ? op.entry : entry))
        : [...snapshot.worldbook.entries, op.entry];
      return {
        ...snapshot,
        worldbook: {
          ...snapshot.worldbook,
          entries,
          updatedAt: new Date().toISOString(),
        },
      };
    }

    default: {
      // Exhaustiveness: unknown ops are no-ops.
      const _never: never = op;
      void _never;
      return snapshot;
    }
  }
}

/** Clone snapshot for undo stack (shallow docs, deep enough for restore). */
export function cloneWorkspaceSnapshot(snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
  return {
    workflow: {
      ...snapshot.workflow,
      nodes: snapshot.workflow.nodes.map((node) => ({
        ...node,
        box: { ...node.box },
        tags: [...node.tags],
        metrics: node.metrics.map((metric) => ({ ...metric })),
        actions: node.actions.map((action) => ({ ...action })),
        preview: { ...node.preview, assets: node.preview.assets ? [...node.preview.assets] : undefined, scores: node.preview.scores?.map((score) => ({ ...score })) },
        config: { ...node.config },
      })),
      edges: snapshot.workflow.edges.map((edge) => ({
        ...edge,
        source: { ...edge.source },
        target: { ...edge.target },
      })),
      // 组成员引用也要随快照克隆——否则撤销恢复与活动文档共享 nodeIds 数组。
      groups: snapshot.workflow.groups?.map((group) => ({ ...group, nodeIds: [...group.nodeIds] })),
    },
    worldbook: {
      ...snapshot.worldbook,
      hardRules: [...snapshot.worldbook.hardRules],
      entries: snapshot.worldbook.entries.map((entry) => ({
        ...entry,
        tags: [...entry.tags],
      })),
    },
  };
}

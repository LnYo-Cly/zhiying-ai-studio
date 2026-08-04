import type { AgentGenerationTask } from "@/lib/zhiying/studio-agent/types";
import {
  getWorkflowNode,
  getWorkflowNodeEdges,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
  type WorkflowNodeKind,
} from "@/lib/zhiying/workflow-model";
import type { Route } from "@/lib/zhiying/route-editor";
import { nodeKindMeta, type DirectorDeskContext } from "./canvas-types";
import { isRenderableNode } from "./canvas-utils";

export function findFallbackSelectedNodeId(workflow: WorkflowDocument, removedNodeId: WorkflowNodeId) {
  return workflow.nodes.find((node) => node.id !== removedNodeId && isRenderableNode(node))?.id ?? null;
}

export function readString(value: unknown): string | undefined {
  const text = typeof value === "string" ? value.trim() : "";
  return text ? text : undefined;
}

export function sameDirectorRoute(left: Route | null, right: Route | null) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function describeGenerationTask(task: AgentGenerationTask) {
  if (task.ok === false) return `失败（${task.error || "未知错误"}）`;
  return `${task.taskId || "任务"}：${task.model || "-"} / ${task.status || "queued"}`;
}

export function getNodeTitle(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  return getWorkflowNode(workflow, nodeId)?.title ?? nodeId;
}

export function getNodeDisplayLabel(kind: Exclude<WorkflowNodeKind, "start" | "end">) {
  return nodeKindMeta[kind].label;
}

export function buildDirectorDeskContext(workflow: WorkflowDocument, nodeId: WorkflowNodeId): DirectorDeskContext {
  const directorNode = getWorkflowNode(workflow, nodeId);
  const edges = getWorkflowNodeEdges(workflow, nodeId);
  const inputs = edges.incoming
    .map((edge) => getWorkflowNode(workflow, edge.source.nodeId))
    .filter((node): node is WorkflowNode => Boolean(node))
    .map((node) => ({
      id: node.id,
      kind: node.kind,
      title: node.title,
      summary: node.summary,
      assets: node.preview.assets ?? [],
    }));
  const sceneEdge = edges.incoming.find((edge) => getWorkflowNode(workflow, edge.source.nodeId)?.kind === "scene");
  const sceneNode = sceneEdge ? getWorkflowNode(workflow, sceneEdge.source.nodeId) : undefined;
  const sceneAsset = sceneNode?.preview.assets?.[0];

  return {
    prompt: workflow.prompt,
    inputs,
    route: directorNode?.directorRoute,
    project: directorNode?.directorProject,
    panorama: sceneEdge && sceneNode && sceneAsset
      ? {
          edgeId: sceneEdge.id,
          sourceNodeId: sceneNode.id,
          imageUrl: sceneAsset,
          fileName: `${sceneNode.title}.png`,
        }
      : undefined,
    outputTargetTitle: getDirectorOutputTargetTitle(workflow, nodeId),
  };
}

export function getDirectorOutputTargetTitle(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  const targetNode = getWorkflowNodeEdges(workflow, nodeId).outgoing
    .filter((edge) => edge.kind !== "result")
    .map((edge) => getWorkflowNode(workflow, edge.target.nodeId))
    .find(Boolean);

  return targetNode?.title ?? "下游分镜";
}

export function getMutableDownstreamVideoNodeIds(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  const result: WorkflowNodeId[] = [];
  const seen = new Set<WorkflowNodeId>([nodeId]);
  const queue = getWorkflowNodeEdges(workflow, nodeId).outgoing
    .filter((edge) => edge.kind !== "result")
    .map((edge) => edge.target.nodeId);

  while (queue.length > 0) {
    const currentNodeId = queue.shift();
    if (!currentNodeId || seen.has(currentNodeId)) continue;

    seen.add(currentNodeId);
    const node = getWorkflowNode(workflow, currentNodeId);
    if (!node) continue;

    if (node.kind === "video") {
      if (!node.directorExport) result.push(node.id);
      continue;
    }

    queue.push(...getWorkflowNodeEdges(workflow, currentNodeId).outgoing
      .filter((edge) => edge.kind !== "result")
      .map((edge) => edge.target.nodeId));
  }

  return result;
}

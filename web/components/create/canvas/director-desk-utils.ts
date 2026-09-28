import {
  getWorkflowNode,
  getWorkflowNodeEdges,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
  type WorkflowNodeKind,
} from "@/lib/zhiying/workflow-model";
import type { Route } from "@/lib/zhiying/route-editor";
import { getImageContentUrls } from "@/lib/zhiying/workflow-types";
import { api } from "@/lib/auth/auth-client";
import type { DirectorImageNode } from "@/lib/zhiying/director/host-ports";
import { nodeKindMeta, type StorageUploadResponse } from "./canvas-types";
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

export function getNodeTitle(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  return getWorkflowNode(workflow, nodeId)?.title ?? nodeId;
}

export function getNodeDisplayLabel(kind: Exclude<WorkflowNodeKind, "start" | "end">) {
  return nodeKindMeta[kind].label;
}

export function readBlobAsDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("无法读取导出视频"));
    reader.onload = () => typeof reader.result === "string"
      ? resolve(reader.result)
      : reject(new Error("导出视频编码失败"));
    reader.readAsDataURL(blob);
  });
}

export async function uploadDirectorDeskData(base64: string, contentType: string, kind: string, projectId: string) {
  const data = await api<StorageUploadResponse>("/api/v1/storage/upload-base64", {
    method: "POST",
    body: { base64, contentType, kind, projectId },
  });
  const storageUri = typeof data?.url === "string" ? data.url.trim() : "";
  if (data?.ok !== true || !storageUri) {
    const message = typeof data?.error === "string" ? data.error : "宿主存储未返回有效结果";
    throw new Error(message);
  }
  return storageUri;
}

/**
 * 预演台 overlay 的图片节点窄面：上游连入节点里能解析出图片的才可供作立牌。
 * content.url/base64/urls 优先，preview.assets 兜底（导演台回写帧也走这里）。
 */
export function getDirectorWorkbenchImageNodes(workflow: WorkflowDocument, nodeId: WorkflowNodeId): DirectorImageNode[] {
  return getWorkflowNodeEdges(workflow, nodeId).incoming
    .map((edge) => getWorkflowNode(workflow, edge.source.nodeId))
    .filter((node): node is WorkflowNode => Boolean(node))
    .map((node): DirectorImageNode | null => {
      const contentUrl = node.content?.kind === "image"
        ? node.content.url ?? node.content.base64 ?? getImageContentUrls(node.content.urls)[0]
        : undefined;
      const url = contentUrl ?? node.preview.assets?.[0];
      return url ? { id: node.id, title: node.title, content: url, storageKey: url } : null;
    })
    .filter((item): item is DirectorImageNode => item !== null);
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

import type { Dispatch, SetStateAction } from "react";
import {
  addWorkflowNode,
  createTextNodeContent,
  parseMarkdownToRichText,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { persistCanvasMediaFile, resolveAssetDeliveryUrls } from "@/lib/zhiying/canvas-media-persist";
import { getSpawnPosition } from "../canvas/canvas-utils";
import { getNodeDisplayLabel } from "../canvas/director-desk-utils";

export function patchNodeMedia(
  item: WorkflowNode,
  kind: "image" | "video" | "audio",
  url: string,
  extra?: { assetIds?: string[]; fileName?: string; status?: WorkflowNode["status"]; progress?: number; prompt?: string },
): WorkflowNode {
  const status = extra?.status || "success";
  if (kind === "image") {
    return {
      ...item,
      status,
      content: {
        kind: "image",
        url,
        urls: [url],
        prompt: extra?.prompt ?? (item.content?.kind === "image" ? item.content.prompt : undefined),
        assetIds: extra?.assetIds ?? (item.content?.kind === "image" ? item.content.assetIds : undefined),
        status: extra?.status,
      },
      preview: { ...item.preview, kind: item.preview.kind === "stack" ? "stack" : "image", assets: [url] },
    };
  }
  if (kind === "video") {
    return {
      ...item,
      status,
      content: {
        kind: "video",
        videoUrl: url,
        prompt: extra?.prompt ?? (item.content?.kind === "video" ? item.content.prompt : undefined),
        assetIds: extra?.assetIds ?? (item.content?.kind === "video" ? item.content.assetIds : undefined),
        status: extra?.status,
        progress: extra?.progress,
      },
      preview: { ...item.preview, kind: "video", assets: [url] },
    };
  }
  return {
    ...item,
    status,
    content: {
      kind: "audio",
      audioUrl: url,
      text: extra?.prompt ?? (item.content?.kind === "audio" ? item.content.text : undefined),
      assetIds: extra?.assetIds ?? (item.content?.kind === "audio" ? item.content.assetIds : undefined),
      status: extra?.status,
    },
    preview: { ...item.preview, assets: [url], caption: extra?.fileName ?? item.preview.caption },
  };
}

type MediaActionDeps = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setSelectedEdgeId: (value: null) => void;
  setComposerNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setBanner: (value: string) => void;
  pushCanvasSnapshot: () => void;
  getNode: (workflow: WorkflowDocument, nodeId: WorkflowNodeId) => WorkflowNode | undefined;
};

export function applyLocalMediaFileImpl(deps: MediaActionDeps, nodeId: WorkflowNodeId, file: File) {
  const { workflow, setWorkflow, setSelectedNodeId, setBanner, pushCanvasSnapshot, getNode } = deps;
  const node = getNode(workflow, nodeId);
  if (!node || (node.kind !== "image" && node.kind !== "video" && node.kind !== "audio")) return;
  const kind = node.kind;
  const localUrl = URL.createObjectURL(file);
  pushCanvasSnapshot();
  setWorkflow((current) => ({
    ...current,
    updatedAt: new Date().toISOString(),
    nodes: current.nodes.map((item) => item.id === nodeId ? patchNodeMedia(item, kind, localUrl, { fileName: file.name, status: "generating" }) : item),
  }));
  setSelectedNodeId(nodeId);
  setBanner(`正在上传到存储… ${file.name}`);
  const projectId = workflow.projectId;
  if (!projectId) {
    setBanner(`已加载本地预览（无 projectId，未持久化）：${file.name}`);
    return;
  }
  void persistCanvasMediaFile(projectId, file, kind)
    .then((persisted) => {
      setWorkflow((current) => ({
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((item) => item.id === nodeId
          ? patchNodeMedia(item, kind, persisted.url, {
            assetIds: persisted.assetId ? [persisted.assetId] : undefined,
            fileName: file.name,
            status: "success",
          })
          : item),
      }));
      URL.revokeObjectURL(localUrl);
      setBanner(`已上传到存储：${file.name}`);
    })
    .catch((error) => {
      setWorkflow((current) => ({
        ...current,
        nodes: current.nodes.map((item) => item.id === nodeId ? { ...item, status: "error" as const } : item),
      }));
      setBanner(`上传失败，保留本地预览：${error instanceof Error ? error.message : "未知错误"}`);
    });
}

export function createNodeFromFileImpl(deps: MediaActionDeps, file: File): WorkflowNodeId | null {
  const { workflow, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner, pushCanvasSnapshot } = deps;
  const mime = file.type || "";
  const name = file.name.toLowerCase();
  const kind: "image" | "video" | "audio" | "text" | null = mime.startsWith("video/") || /\.(mp4|webm|mov)$/i.test(name)
    ? "video"
    : mime.startsWith("audio/") || /\.(mp3|wav|m4a|ogg)$/i.test(name)
      ? "audio"
      : mime.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(name)
        ? "image"
        : mime.startsWith("text/") || /\.(txt|md)$/i.test(name)
          ? "text"
          : null;
  if (!kind) {
    setBanner("不支持的文件类型（图片/视频/音频/文本）。");
    return null;
  }
  pushCanvasSnapshot();
  const inserted = addWorkflowNode(workflow, kind, getSpawnPosition(kind, undefined, workflow), {
    status: "default",
    title: file.name.replace(/\.[^.]+$/, "").slice(0, 40) || undefined,
  });
  if (!inserted.nodeId) return null;
  setWorkflow(inserted.workflow);
  if (kind === "text") {
    void file.text().then((body) => {
      const doc = parseMarkdownToRichText(body);
      setWorkflow((current) => ({
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => node.id === inserted.nodeId
          ? { ...node, content: createTextNodeContent(doc), status: "success" as const }
          : node),
      }));
    });
  }
  setSelectedNodeId(inserted.nodeId);
  setSelectedEdgeId(null);
  setComposerNodeId(null);
  setBanner(`已创建${getNodeDisplayLabel(kind)}节点：${file.name}`);
  return inserted.nodeId;
}

export function hydrateSubmissionMedia(
  deps: Pick<MediaActionDeps, "setWorkflow" | "setBanner" | "workflow">,
  nodeId: WorkflowNodeId,
  assetIds: string[],
  prompt: string,
) {
  const projectId = deps.workflow.projectId;
  if (!projectId || !assetIds.length) return;
  void resolveAssetDeliveryUrls(projectId, assetIds).then((urls) => {
    const url = urls[0];
    if (!url) return;
    deps.setWorkflow((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => {
        if (node.id !== nodeId) return node;
        if (node.kind === "image" || node.kind === "video" || node.kind === "audio") {
          return patchNodeMedia(node, node.kind, url, { assetIds, prompt, status: "success", progress: 100 });
        }
        return node;
      }),
    }));
    deps.setBanner("生成结果已写入节点预览。");
  }).catch(() => undefined);
}

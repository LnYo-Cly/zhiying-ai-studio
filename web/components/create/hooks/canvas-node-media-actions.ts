import type { Dispatch, SetStateAction } from "react";
import { createProjectAsset, uploadProjectAssetFile } from "@/lib/zhiying/library-asset-api";
import { submitInpaintGeneration } from "../canvas/run-selection-generation";
import { attachOutpaintListener } from "./canvas-outpaint-actions";
import {
  addWorkflowNode,
  connectWorkflowNodes,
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
  extra?: { assetIds?: string[]; urls?: string[]; fileName?: string; status?: WorkflowNode["status"]; progress?: number; prompt?: string },
): WorkflowNode {
  const status = extra?.status || "success";
  if (kind === "image") {
    // 多图：urls 全量落（折叠展示由预览层负责），此前只回写首张导致 count>1 结果被折叠。
    const urls = extra?.urls?.length ? extra.urls : [url];
    return {
      ...item,
      status,
      content: {
        kind: "image",
        url: urls[0],
        urls,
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
    if (!urls.length) return;
    const url = urls[0];
    deps.setWorkflow((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => {
        if (node.id !== nodeId) return node;
        if (node.kind === "image" || node.kind === "video" || node.kind === "audio") {
          return patchNodeMedia(node, node.kind, url, { assetIds, urls, prompt, status: "success", progress: 100 });
        }
        return node;
      }),
    }));
    deps.setBanner("生成结果已写入节点预览。");
  }).catch(() => undefined);
}

export type EditIntentDeps = {
  workflow: import("@/lib/zhiying/workflow-model").WorkflowDocument;
  getNode: (workflow: import("@/lib/zhiying/workflow-model").WorkflowDocument, nodeId: import("@/lib/zhiying/workflow-model").WorkflowNodeId) => import("@/lib/zhiying/workflow-model").WorkflowNode | undefined;
  pushCanvasSnapshot: () => void;
  setWorkflow: (updater: (current: import("@/lib/zhiying/workflow-model").WorkflowDocument) => import("@/lib/zhiying/workflow-model").WorkflowDocument) => void;
  setSelectedNodeId: (id: import("@/lib/zhiying/workflow-model").WorkflowNodeId) => void;
  setSelectedEdgeId: (id: null) => void;
  setComposerNodeId: (id: import("@/lib/zhiying/workflow-model").WorkflowNodeId | null) => void;
  setBanner: (value: string) => void;
};

/** 图片编辑意图（工具栏 高清/变体）：预填编辑提示词 + 源图资产，打开 Composer。 */
export function attachComposerEditIntentListener(deps: EditIntentDeps) {
  const onEditIntent = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId: string; preset: string; sourceAssetIds: string[] }>).detail;
    if (!deps.getNode(deps.workflow, detail.nodeId as import("@/lib/zhiying/workflow-model").WorkflowNodeId)) return;
    deps.pushCanvasSnapshot();
    const apply = (current: import("@/lib/zhiying/workflow-model").WorkflowDocument) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((item) => item.id === detail.nodeId
        ? { ...item, content: { ...(item.content ?? { kind: "image" }), kind: "image", prompt: detail.preset }, config: { ...item.config, sourceAssetIds: detail.sourceAssetIds } }
        : item) as import("@/lib/zhiying/workflow-model").WorkflowNode[],
    } as import("@/lib/zhiying/workflow-model").WorkflowDocument);
    deps.setWorkflow(apply);
    deps.setSelectedNodeId(detail.nodeId as import("@/lib/zhiying/workflow-model").WorkflowNodeId);
    deps.setSelectedEdgeId(null);
    deps.setComposerNodeId(detail.nodeId as import("@/lib/zhiying/workflow-model").WorkflowNodeId);
    deps.setBanner("已进入图片编辑：确认提示词后发送。");
  };
  window.addEventListener("zhiying:composer-edit", onEditIntent as EventListener);
  return () => window.removeEventListener("zhiying:composer-edit", onEditIntent as EventListener);
}

/** 图片编辑监听（zhiying:canvas-inpaint 局部重绘 + zhiying:canvas-outpaint 扩图）统一挂载点。 */
export function attachImageEditListeners(args: {
  workflow: import("@/lib/zhiying/workflow-model").WorkflowDocument;
  projectId?: string;
  setBanner: (message: string) => void;
  setWorkflow: import("react").Dispatch<import("react").SetStateAction<import("@/lib/zhiying/workflow-model").WorkflowDocument>>;
  applyComposerSubmission: (nodeId: import("@/lib/zhiying/workflow-model").WorkflowNodeId, submission: import("@/lib/zhiying/studio-agent/types").ComposerSubmission, prompt: string) => void;
}) {
  const onInpaint = async (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; prompt?: string; sourceAssetId?: string; maskBlob?: Blob }>).detail;
    if (!detail?.nodeId || !detail.prompt || !detail.sourceAssetId || !detail.maskBlob) return;
    const projectId = args.workflow.projectId && args.workflow.projectId !== "local-canvas" ? args.workflow.projectId : null;
    if (!projectId) { args.setBanner("局部重绘需要已保存的项目。"); return; }
    // 编辑意图标记：成功后结果落新节点（applyComposerSubmission 的 isEditResult 判定）。
    args.setWorkflow((current) => ({
      ...current,
      nodes: current.nodes.map((node) => node.id === detail.nodeId
        ? { ...node, config: { ...node.config, sourceAssetIds: [detail.sourceAssetId] } } as import("@/lib/zhiying/workflow-model").WorkflowNode
        : node),
    }));
    try {
      const asset = await createProjectAsset(projectId, {
        type: "reference_image",
        name: "重绘 mask",
        metadata: { role: "inpaint-mask", sourceNodeId: detail.nodeId },
      });
      await uploadProjectAssetFile(projectId, asset.assetId, detail.maskBlob, "mask.png", "original");
      await submitInpaintGeneration(args, {
        nodeId: detail.nodeId,
        prompt: detail.prompt,
        sourceAssetId: detail.sourceAssetId,
        maskAssetId: asset.assetId,
      });
    } catch (error) {
      args.setBanner("局部重绘失败：" + (error instanceof Error ? error.message : "请重试"));
    }
  };
  window.addEventListener("zhiying:canvas-inpaint", onInpaint);
  const detachOutpaint = attachOutpaintListener(args);
  return () => {
    window.removeEventListener("zhiying:canvas-inpaint", onInpaint);
    detachOutpaint();
  };
}

/** 多图卡牌「设为主图」（zhiying:node-set-primary）→ 持久化 content.selectedIndex。 */
export function attachSetPrimaryListener(args: { setWorkflow: import("react").Dispatch<import("react").SetStateAction<import("@/lib/zhiying/workflow-model").WorkflowDocument>> }) {
  const onSetPrimary = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; index?: number }>).detail;
    if (!detail?.nodeId || typeof detail.index !== "number") return;
    args.setWorkflow((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => node.id === detail.nodeId && node.content?.kind === "image"
        ? { ...node, content: { ...node.content, selectedIndex: detail.index } }
        : node),
    }));
  };
  window.addEventListener("zhiying:node-set-primary", onSetPrimary);
  return () => window.removeEventListener("zhiying:node-set-primary", onSetPrimary);
}

/**
 * 图片编辑结果落新节点（applyComposerSubmission succeeded 分支调用）：
 * 新建 image 节点承载编辑结果 + reference 边回原节点（原图保留可对比），
 * 并清掉原节点的编辑意图（config.sourceAssetIds）。
 * 返回新节点 id；不适用（非编辑结果）返回 null。
 */
export function spawnEditResultNode(
  setWorkflow: import("react").Dispatch<import("react").SetStateAction<import("@/lib/zhiying/workflow-model").WorkflowDocument>>,
  workflow: import("@/lib/zhiying/workflow-model").WorkflowDocument,
  sourceNodeId: string,
  sourceTitle: string,
): string | null {
  const source = workflow.nodes.find((item) => item.id === sourceNodeId);
  if (!source) return null;
  const inserted = addWorkflowNode(workflow, "image", getSpawnPosition("image", source, workflow), {
    title: `${sourceTitle} · 编辑`,
    status: "success",
  });
  if (!inserted.nodeId) return null;
  const wired = connectWorkflowNodes(inserted.workflow, source.id, inserted.nodeId, "reference");
  const nextWorkflow = wired.edgeId ? wired.workflow : inserted.workflow;
  const cleared = {
    ...nextWorkflow,
    nodes: nextWorkflow.nodes.map((item: import("@/lib/zhiying/workflow-model").WorkflowNode) => item.id === sourceNodeId
      ? { ...item, config: Object.fromEntries(Object.entries(item.config ?? {}).filter(([key]) => key !== "sourceAssetIds")) }
      : item),
  };
  setWorkflow(cleared);
  return inserted.nodeId;
}

import type { Dispatch, SetStateAction } from "react";
import { listComposerModels, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import {
  addWorkflowNode, connectWorkflowNodes, createWorkflowId,
  type WorkflowDocument, type WorkflowNode, type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { extractVideoFrame } from "@/lib/zhiying/frame-extract";
import { persistCanvasMediaFile } from "@/lib/zhiying/canvas-media-persist";
import { getSpawnPosition } from "../canvas/canvas-utils";

/**
 * LibTV1.5「智能续写」（zhiying:video-continue，重拍▾ 菜单派发）：
 * 适配器无视频 extend 参数（supportedGenerationTypes 无 continuation）→ prompt 级
 * 实现：尾帧抽为图片资产 → spawn 图片节点 + 续写视频节点（continuity 边回源、
 * reference 边接首帧）→ 以 first-frame 生成类型真实提交。全链路无伪造件。
 */
export const VIDEO_CONTINUE_EVENT = "zhiying:video-continue";

export const DEFAULT_CONTINUE_PROMPT = "承接上一镜的画面、人物与动作，镜头自然延续推进";

/** 续写 draft 组装（纯函数，测试面）：首帧 = 刚提取的尾帧资产。 */
export function buildContinueDraft(args: {
  workflow: WorkflowDocument;
  source: WorkflowNode;
  videoNodeId: WorkflowNodeId;
  frameNodeId: WorkflowNodeId;
  frameAssetId?: string;
  prompt: string;
  modelId?: string;
}): ComposerDraft {
  const { workflow, source, videoNodeId, frameNodeId, frameAssetId, prompt, modelId } = args;
  const video = source.content?.kind === "video" ? source.content : null;
  return {
    schemaVersion: "1",
    projectId: workflow.projectId && workflow.projectId !== "local-canvas" ? workflow.projectId : "local-canvas",
    nodeId: videoNodeId,
    nodeKind: "video",
    modality: "video",
    operation: "generate",
    prompt,
    references: [{
      referenceId: `${videoNodeId}_ff`,
      sourceNodeId: frameNodeId,
      sourceNodeKind: "image",
      slot: "first-frame",
      ordinal: 1,
      assetId: frameAssetId,
    }],
    modelId,
    parameters: {
      generationType: "first-frame",
      video: {
        ratio: video?.settings?.ratio ?? "16:9",
        quality: video?.settings?.quality ?? "720p",
        durationSeconds: video?.settings?.durationSeconds ?? 5,
        generateAudio: video?.settings?.generateAudio ?? true,
        count: 1,
      },
      autoValidateAssets: true,
      autoLinkReferences: true,
    },
    clientRequestId: `continue_${source.id}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`,
  };
}

export function attachVideoContinueListener(args: {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setBanner: (message: string) => void;
  applyComposerSubmission: (
    nodeId: WorkflowNodeId,
    submission: ComposerSubmission,
    prompt: string,
    options?: { draft?: Omit<ComposerDraft, "clientRequestId"> },
  ) => void;
}): () => void {
  const { workflow, setWorkflow, setSelectedNodeId, setBanner, applyComposerSubmission } = args;
  const onContinue = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; prompt?: string }>).detail;
    const source = detail?.nodeId ? workflow.nodes.find((item) => item.id === detail.nodeId) : undefined;
    const video = source?.content?.kind === "video" ? source.content : null;
    if (!source || !video?.videoUrl) { setBanner("该节点没有可续写的视频内容。"); return; }
    if (source.status === "generating") { setBanner("节点正在生成中，请稍后再续写。"); return; }
    const prompt = detail.prompt?.trim() || DEFAULT_CONTINUE_PROMPT;
    setBanner("智能续写：正在提取尾帧…");
    void (async () => {
      // 预生成两个新节点 id：提交链路要同步持有。
      const frameNodeId = createWorkflowId("node") as WorkflowNodeId;
      const videoNodeId = createWorkflowId("node") as WorkflowNodeId;
      try {
        const blob = await extractVideoFrame(video.videoUrl!);
        const persisted = await persistCanvasMediaFile(
          workflow.projectId,
          new File([blob], `continue-${source.id}.jpg`, { type: "image/jpeg" }),
          "image",
        );
        setWorkflow((current) => {
          const src = current.nodes.find((item) => item.id === source.id);
          if (!src) return current;
          // 尾帧图片节点（reference 边 → 续写节点 = 首帧参考槽）。
          const imageInsert = addWorkflowNode(current, "image", getSpawnPosition("image", src, current), {
            title: `${src.title} · 续写首帧`,
            status: "success",
            preview: { kind: "image", assets: [persisted.url] },
            content: { kind: "image", url: persisted.url, assetIds: persisted.assetId ? [persisted.assetId] : undefined },
            config: persisted.assetId ? { assetId: persisted.assetId } : {},
          });
          if (!imageInsert.nodeId) return current;
          let next = {
            ...imageInsert.workflow,
            nodes: imageInsert.workflow.nodes.map((node) => node.id === imageInsert.nodeId ? { ...node, id: frameNodeId } : node),
          };
          // 续写视频节点（continuity 边回源视频 = 与上一镜衔接）。
          const videoInsert = addWorkflowNode(next, "video", getSpawnPosition("video", src, next), {
            title: `${src.title} · 续写`,
            status: "generating",
            content: {
              kind: "video",
              prompt,
              generationType: "first-frame",
              settings: video.settings,
              references: [{ role: "first-frame", nodeId: frameNodeId, assetId: persisted.assetId, resolvedUrl: persisted.url }],
            },
          });
          if (!videoInsert.nodeId) return next;
          next = {
            ...videoInsert.workflow,
            nodes: videoInsert.workflow.nodes.map((node) => node.id === videoInsert.nodeId ? { ...node, id: videoNodeId } : node),
          };
          const frameEdge = connectWorkflowNodes(next, frameNodeId, videoNodeId, "reference");
          const continuityEdge = connectWorkflowNodes(frameEdge.workflow, src.id, videoNodeId, "continuity");
          return continuityEdge.workflow;
        });
        let modelId = video.model;
        if (!modelId) {
          try {
            modelId = (await listComposerModels("video")).find((model) => model.enabled)?.id;
          } catch { /* 沿用后端默认路由 */ }
        }
        const draft = buildContinueDraft({ workflow, source, videoNodeId, frameNodeId, frameAssetId: persisted.assetId, prompt, modelId });
        const quote = await quoteComposer(draft);
        const submission = await submitComposer(quote.quoteId, draft);
        applyComposerSubmission(videoNodeId, submission, prompt, { draft });
        setSelectedNodeId(videoNodeId);
        setBanner("智能续写已提交：尾帧作首帧参考，续写结果落新视频节点。");
      } catch (error) {
        setWorkflow((current) => ({
          ...current,
          nodes: current.nodes.map((node) => node.id === videoNodeId ? { ...node, status: "error" as const } : node),
        }));
        setBanner("智能续写失败：" + (error instanceof Error ? error.message : "请重试"));
      }
    })();
  };
  window.addEventListener(VIDEO_CONTINUE_EVENT, onContinue);
  return () => window.removeEventListener(VIDEO_CONTINUE_EVENT, onContinue);
}

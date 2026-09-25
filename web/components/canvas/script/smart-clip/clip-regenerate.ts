import type { Dispatch, SetStateAction } from "react";
import { listComposerModels, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerModality, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import {
  getImageContentUrls,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { getIncomingComposerReferences, withMaterialSummary } from "@/components/canvas/composer-reference-utils";
import { resolveEditSources } from "@/components/canvas/node-local-composer-types";
import { clipDuration, findClip, type TrackClip } from "./timeline-model";
import { replaceClipMedia } from "./timeline-ops";
import { nodeTimeline, smartClipContentWith } from "./film-timeline-store";

/**
 * G6 定点重拍：时间线 clip → 来源节点（clip.sourceNodeId）参数整段重生成，
 * 完成经 G2 派生语义落新结果节点（源节点不动），再把新资产写回 clip 原位。
 * 后端无「片段级」生成任务类型，按整段 clip 时长重生成——进度全部真实（
 * 走 quote→submit→workspace 轮询器），不伪造。
 */

export const CLIP_REGENERATE_EVENT = "zhiying:clip-regenerate";

export function dispatchClipRegenerate(clipId: string) {
  window.dispatchEvent(new CustomEvent(CLIP_REGENERATE_EVENT, { detail: { clipId } }));
}

const REGENERABLE_KINDS = new Set(["video", "image", "audio"]);

/** clipId 反查持有它的成片节点（clip id 全局唯一，跨 smart-clip 节点线性找）。 */
export function findClipTimelineOwner(
  workflow: WorkflowDocument,
  clipId: string,
): { nodeId: WorkflowNodeId; clip: TrackClip } | null {
  for (const node of workflow.nodes) {
    if (node.kind !== "smart-clip") continue;
    const project = nodeTimeline(node);
    const hit = project ? findClip(project, clipId) : null;
    if (hit) return { nodeId: node.id, clip: hit.clip };
  }
  return null;
}

function promptOf(node: WorkflowNode): string {
  const c = node.content;
  if (!c) return "";
  if (c.kind === "image" || c.kind === "video") return c.prompt ?? "";
  if (c.kind === "audio") return c.text ?? "";
  return "";
}

/**
 * 重生成 draft：沿用来源节点参数（提示词/设置/入边引用/编辑源图），
 * 只把视频时长收窄到 clip 时长（1–10s，与 composer 时长滑杆同域）。
 */
export function clipRegenerationDraft(
  workflow: WorkflowDocument,
  source: WorkflowNode,
  clip: TrackClip,
  modelId?: string,
): ComposerDraft | null {
  if (!REGENERABLE_KINDS.has(source.kind)) return null;
  const modality = source.kind as ComposerModality;
  const prompt = promptOf(source);
  const references = getIncomingComposerReferences(source, workflow.edges, new Map(workflow.nodes.map((item) => [item.id, item])));
  const sourceAssetIds = source.kind === "image" ? resolveEditSources(source, workflow.nodes, references) : undefined;
  if (!prompt.trim() && !(sourceAssetIds && sourceAssetIds.length)) return null;
  const image = source.content?.kind === "image" ? source.content : null;
  const video = source.content?.kind === "video" ? source.content : null;
  const clipSeconds = Math.max(1, Math.min(10, Math.round(clipDuration(clip))));
  return {
    schemaVersion: "1",
    projectId: workflow.projectId && workflow.projectId !== "local-canvas" ? workflow.projectId : "local-canvas",
    nodeId: source.id,
    nodeKind: modality,
    modality,
    operation: "generate",
    // G9：入边素材摘要前置一行（与打组运行 buildDraft 同惯例）。
    prompt: withMaterialSummary(prompt, references),
    references,
    modelId,
    parameters: {
      generationType: video?.generationType,
      image: source.kind === "image"
        ? {
            ratio: image?.ratio ?? "16:9",
            resolution: image?.resolution ?? "1k",
            count: 1,
            referenceStrength: image?.referenceStrength,
            sourceAssetIds,
          }
        : undefined,
      video: source.kind === "video"
        ? {
            ratio: video?.settings?.ratio ?? "16:9",
            quality: video?.settings?.quality ?? "720p",
            durationSeconds: clipSeconds,
            generateAudio: video?.settings?.generateAudio ?? true,
            count: 1,
          }
        : undefined,
      autoValidateAssets: true,
      autoLinkReferences: true,
    },
    clientRequestId: `clipregen_${clip.id}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`,
  };
}

type RegeneratedMedia = { srcUrl: string; assetId: string; mediaType: NonNullable<TrackClip["mediaType"]> };

/** 派生结果节点的可用媒体（assetId 必备——clip.assetId 是重签/导出的事实源）。 */
function regeneratedMediaOf(node: WorkflowNode): RegeneratedMedia | null {
  const c = node.content;
  const assetId = c && "assetIds" in c ? c.assetIds?.find(Boolean) : undefined;
  if (!c || !assetId) return null;
  if (c.kind === "video" && c.videoUrl) return { srcUrl: c.videoUrl, assetId, mediaType: "video" };
  if (c.kind === "image") {
    const url = c.url || getImageContentUrls(c.urls)[0];
    if (url) return { srcUrl: url, assetId, mediaType: "image" };
  }
  if (c.kind === "audio" && c.audioUrl) return { srcUrl: c.audioUrl, assetId, mediaType: "audio" };
  return null;
}

/** 结果资产写回 clip：只换媒体指针（srcUrl/assetId/mediaType），时间窗不动。 */
export function applyClipMediaReplacement(
  workflow: WorkflowDocument,
  clipId: string,
  media: RegeneratedMedia,
): WorkflowDocument {
  const owner = findClipTimelineOwner(workflow, clipId);
  if (!owner) return workflow;
  const node = workflow.nodes.find((item) => item.id === owner.nodeId);
  const project = node ? nodeTimeline(node) : null;
  if (!project) return workflow;
  const next = replaceClipMedia(project, clipId, media);
  if (next === project) return workflow;
  return {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: workflow.nodes.map((item) => (item.id === owner.nodeId ? { ...item, content: smartClipContentWith(next, item.content) } : item)),
  };
}

/** submissionId → 待回写 clip。模块级单例（一个工作区实例一份），不持久化。 */
export const pendingClipRegenerations = new Map<string, { clipId: string }>();

export function submissionOwnerOf(workflow: WorkflowDocument, submissionId: string): WorkflowNode | undefined {
  return workflow.nodes.find((node) => node.content && "submissionId" in node.content && node.content.submissionId === submissionId);
}

/**
 * 结果落定检查：每次 attach（workflow 变更即重挂）扫一遍 pending——
 * 成功且有媒体 → 回写 clip；失败 → 提示并弃单；仍在跑 → 等下一轮。
 */
export function settleClipRegenerations(
  workflow: WorkflowDocument,
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>,
  setBanner: (message: string) => void,
) {
  for (const [submissionId, entry] of [...pendingClipRegenerations]) {
    const owner = submissionOwnerOf(workflow, submissionId);
    if (!owner) continue;
    const content = owner.content;
    const failed = owner.status === "error" || (content && "status" in content && content.status === "failed");
    if (failed) {
      pendingClipRegenerations.delete(submissionId);
      setBanner("片段重生成失败，原片段未动（结果节点保留失败详情可重试）。");
      continue;
    }
    const media = owner.status === "success" ? regeneratedMediaOf(owner) : null;
    if (!media) continue;
    pendingClipRegenerations.delete(submissionId);
    setWorkflow((current) => applyClipMediaReplacement(current, entry.clipId, media));
    setBanner("片段重生成完成，已原位替换为新结果。");
  }
}

export function attachClipRegenerateListener(args: {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setBanner: (message: string) => void;
  applyComposerSubmission: (
    nodeId: WorkflowNodeId,
    submission: ComposerSubmission,
    prompt: string,
    options?: { draft?: Omit<ComposerDraft, "clientRequestId"> },
  ) => void;
}): () => void {
  const { workflow, setWorkflow, setBanner, applyComposerSubmission } = args;
  settleClipRegenerations(workflow, setWorkflow, setBanner);

  const onRegenerate = (event: Event) => {
    const clipId = (event as CustomEvent<{ clipId?: string }>).detail?.clipId;
    if (!clipId) return;
    const owner = findClipTimelineOwner(workflow, clipId);
    if (!owner) { setBanner("找不到该片段所属的时间线。"); return; }
    const source = owner.clip.sourceNodeId
      ? workflow.nodes.find((item) => item.id === owner.clip.sourceNodeId)
      : undefined;
    if (!source || !REGENERABLE_KINDS.has(source.kind)) {
      setBanner("该片段没有可重生成的来源生成节点（仅支持图/视频/音频生成节点）。");
      return;
    }
    if (source.status === "generating") { setBanner("来源节点正在生成中，请稍后再重生成。"); return; }
    void (async () => {
      try {
        const preferred = source.content && "model" in source.content ? source.content.model : undefined;
        let modelId = preferred;
        if (!modelId) {
          try {
            modelId = (await listComposerModels(source.kind as ComposerModality)).find((model) => model.enabled)?.id;
          } catch { /* 沿用后端默认路由 */ }
        }
        const draft = clipRegenerationDraft(workflow, source, owner.clip, modelId);
        if (!draft) { setBanner("来源节点没有可复用的生成参数（缺少提示词或源图）。"); return; }
        const quote = await quoteComposer(draft);
        const submission = await submitComposer(quote.quoteId, draft);
        if (!submission.submissionId) throw new Error(submission.error?.message || "提交失败");
        pendingClipRegenerations.set(submission.submissionId, { clipId });
        applyComposerSubmission(source.id, submission, draft.prompt ?? "", { draft });
        setBanner(`已提交「${source.title}」的片段重生成，完成后自动替换片段。`);
      } catch (error) {
        setBanner("片段重生成提交失败：" + (error instanceof Error ? error.message : "请重试"));
      }
    })();
  };

  window.addEventListener(CLIP_REGENERATE_EVENT, onRegenerate);
  return () => window.removeEventListener(CLIP_REGENERATE_EVENT, onRegenerate);
}

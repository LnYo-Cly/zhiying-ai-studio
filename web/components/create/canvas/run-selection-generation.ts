import { listComposerModels, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerModality, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import type { WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getIncomingComposerReferences, withMaterialSummary } from "@/components/canvas/composer-reference-utils";
import { isCompletedDraftVideoNode, resolvePromoteTarget } from "@/components/canvas/draft-promote-banner";
import { resolveEditSources, VIDEO_QUALITIES, type VideoSettings } from "@/components/canvas/node-local-composer-types";

/**
 * 打组运行（LibTV §11.22.5 多选栏「运行」）：不打开 Composer，按节点现状
 * 直接报价→提交。提示词读 content.prompt/text，图生图源图走 resolveEditSources
 * （编辑意图 > 参考边指向的图片节点资产），多图数量读 config.imageCount。
 *
 * 提交结果仍经 applyComposerSubmission 写回节点（status=generating +
 * submissionId），workspace 轮询器接管后续状态——与 Composer 内发送同一条链路。
 */

type Args = {
  workflow: WorkflowDocument;
  projectId?: string;
  setBanner: (message: string) => void;
  applyComposerSubmission: (
    nodeId: WorkflowNodeId,
    submission: ComposerSubmission,
    prompt: string,
    options?: { imageIndex?: number; draft?: Omit<ComposerDraft, "clientRequestId">; deriveToNewNode?: boolean },
  ) => void;
};

type GenerationOptions = {
  imageCount?: number;
  imageIndex?: number;
  includeText?: boolean;
};

const RUNNABLE_KINDS = new Set(["image", "video", "audio"]);

function promptOf(node: WorkflowNode): string {
  const c = node.content;
  if (!c) return "";
  if (c.kind === "image" || c.kind === "video") return c.prompt ?? "";
  if (c.kind === "audio") return c.text ?? "";
  if (c.kind === "text") return c.prompt ?? "";
  return "";
}

function modalityOf(node: WorkflowNode): ComposerModality {
  return (RUNNABLE_KINDS.has(node.kind) ? node.kind : "text") as ComposerModality;
}

/** 模型选择：节点未带 config.modelId 时按模态取目录第一个启用模型（quote 必填）。 */
async function resolveModelId(modality: ComposerModality, preferred?: string): Promise<string | undefined> {
  if (preferred) return preferred;
  try {
    const models = await listComposerModels(modality);
    return models.find((model) => model.enabled)?.id;
  } catch {
    return undefined;
  }
}

function buildDraft(node: WorkflowNode, workflow: WorkflowDocument, projectId: string, modelId: string | undefined, imageCount?: number): ComposerDraft | null {
  const prompt = promptOf(node);
  const references = getIncomingComposerReferences(node, workflow.edges, new Map(workflow.nodes.map((item) => [item.id, item])));
  const sourceAssetIds = node.kind === "image"
    ? resolveEditSources(node, workflow.nodes, references)
    : undefined;
  if (!prompt.trim() && !(sourceAssetIds && sourceAssetIds.length)) return null;
  const modality = modalityOf(node);
  const content = node.content?.kind === "image" ? node.content : null;
  const videoContent = node.content?.kind === "video" ? node.content : null;
  const configuredCount = Number(content?.count ?? node.config?.imageCount);
  const count = imageCount ?? (configuredCount === 2 || configuredCount === 4 ? configuredCount : 1);
  return {
    schemaVersion: "1",
    projectId,
    nodeId: node.id,
    nodeKind: modality,
    modality,
    operation: "generate",
    // G9：入边素材摘要前置一行（类型+标题），显式 @ 引用仍在 references 中。
    prompt: withMaterialSummary(prompt, references),
    references,
    modelId,
    parameters: {
      generationType: node.kind === "video" ? videoContent?.generationType : undefined,
      image: node.kind === "image"
        ? {
            ratio: content?.ratio ?? "16:9",
            resolution: content?.resolution ?? "1k",
            count,
            referenceStrength: content?.referenceStrength,
            sourceAssetIds,
          }
        : undefined,
      video: node.kind === "video"
        ? {
            ratio: videoContent?.settings?.ratio ?? "16:9",
            quality: videoContent?.settings?.quality ?? "720p",
            durationSeconds: videoContent?.settings?.durationSeconds ?? 5,
            generateAudio: videoContent?.settings?.generateAudio ?? true,
            count: videoContent?.settings?.count ?? 1,
          }
        : undefined,
      autoValidateAssets: true,
      autoLinkReferences: true,
    },
    clientRequestId: `group_${node.id}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`,
  };
}

export async function runSelectionGeneration(
  { workflow, projectId, setBanner, applyComposerSubmission }: Args,
  nodeIds: string[],
  options?: GenerationOptions,
) {
  const targets = workflow.nodes.filter((node) =>
    (RUNNABLE_KINDS.has(node.kind) || (options?.includeText && node.kind === "text"))
    && (node.status !== "generating" || options?.imageIndex !== undefined)
    && nodeIds.includes(node.id));
  if (!targets.length) {
    setBanner("选中节点没有可运行的内容（需为图片/视频/音频且带提示词或源图）。");
    return;
  }
  const effectiveProjectId = projectId && projectId !== "local-canvas" ? projectId : "local-canvas";
  const modelCache = new Map<ComposerModality, string | undefined>();
  let submitted = 0;
  const failures: string[] = [];
  for (const node of targets) {
    const modality = modalityOf(node);
    const preferredModel = node.content?.kind === "image" || node.content?.kind === "video" || node.content?.kind === "audio"
      ? node.content.model
      : undefined;
    if (!modelCache.has(modality)) modelCache.set(modality, await resolveModelId(modality, preferredModel));
    const draft = buildDraft(node, workflow, effectiveProjectId, modelCache.get(modality), options?.imageCount);
    if (!draft) continue;
    try {
      const quote = await quoteComposer(draft);
      const result = await submitComposer(quote.quoteId, draft);
      applyComposerSubmission(node.id as WorkflowNodeId, result, draft.prompt ?? "", { imageIndex: options?.imageIndex, draft });
      submitted += 1;
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : "提交失败";
      applyComposerSubmission(node.id as WorkflowNodeId, {
        submissionId: "",
        status: "failed",
        modality,
        reservedCredits: 0,
        error: { code: "submission_submit_failed", message },
      }, draft.prompt ?? "", { imageIndex: options?.imageIndex, draft });
      failures.push(`${node.title}: ${message}`);
    }
  }
  if (submitted && failures.length) setBanner(`已提交 ${submitted} 个生成任务；${failures.length} 个失败（${failures[0]}）。`);
  else if (submitted) setBanner(`已提交 ${submitted} 个生成任务，节点进入生成中。`);
  else setBanner(failures[0] ?? "没有可提交的生成任务。");
}

/** 预检：选中集合里有多少节点可被「运行」命中（用于按钮置灰与提示）。 */
export function countRunnableNodes(workflow: WorkflowDocument, nodeIds: string[]): number {
  return workflow.nodes.filter((node) => RUNNABLE_KINDS.has(node.kind) && node.status !== "generating" && nodeIds.includes(node.id) && promptOf(node).trim()).length;
}

/** 预检：选中集合里有多少已完成的草稿视频节点可一键批量升级为正片。 */
export function countPromotableDraftNodes(workflow: WorkflowDocument, nodeIds: string[]): number {
  return workflow.nodes.filter((node) => nodeIds.includes(node.id) && isCompletedDraftVideoNode(node)).length;
}

/**
 * 批量草稿升正片：选中多个已完成草稿视频后，一键以原提示词/参考边与正片清晰度派生新节点，
 * 原草稿全部保留，不破坏已有预览。
 */
export async function promoteSelectedDraftVideos(
  { workflow, projectId, setBanner, applyComposerSubmission }: Args,
  nodeIds: string[],
) {
  const targets = workflow.nodes.filter((node) => nodeIds.includes(node.id) && isCompletedDraftVideoNode(node));
  if (!targets.length) {
    setBanner("选中节点中没有可升级的已完成草稿视频。");
    return;
  }
  const effectiveProjectId = projectId && projectId !== "local-canvas" ? projectId : "local-canvas";
  let videoModels: Awaited<ReturnType<typeof listComposerModels>> = [];
  try { videoModels = await listComposerModels("video"); } catch { /* 沿用节点记录模型 */ }
  const defaultVideoModel = videoModels.find((item) => item.enabled);
  let submitted = 0;
  const failures: string[] = [];
  for (const node of targets) {
    const videoContent = node.content?.kind === "video" ? node.content : null;
    const rawQuality = videoContent?.settings?.quality;
    const currentQuality: VideoSettings["quality"] = rawQuality && (VIDEO_QUALITIES as readonly string[]).includes(rawQuality) ? (rawQuality as VideoSettings["quality"]) : "1080p";
    const target = resolvePromoteTarget(node, { quality: currentQuality }, videoModels, defaultVideoModel);
    if (!target) continue;
    const base = buildDraft(node, workflow, effectiveProjectId, target.modelId ?? defaultVideoModel?.id);
    if (!base) continue;
    const finalDraft: ComposerDraft = {
      ...base,
      modelId: target.modelId ?? base.modelId,
      parameters: {
        ...base.parameters,
        draft: false,
        finalModelId: undefined,
        finalQuality: undefined,
        video: {
          ratio: videoContent?.settings?.ratio ?? "16:9",
          quality: target.quality,
          durationSeconds: videoContent?.settings?.durationSeconds ?? 5,
          generateAudio: videoContent?.settings?.generateAudio ?? true,
          count: videoContent?.settings?.count ?? 1,
        },
      },
      clientRequestId: `promote_${node.id}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`,
    };
    try {
      const quote = await quoteComposer(finalDraft);
      const result = await submitComposer(quote.quoteId, finalDraft);
      applyComposerSubmission(node.id as WorkflowNodeId, result, finalDraft.prompt ?? "", { draft: finalDraft, deriveToNewNode: true });
      submitted += 1;
    } catch (error) {
      failures.push(`${node.title}: ${error instanceof Error && error.message ? error.message : "提交失败"}`);
    }
  }
  if (submitted && failures.length) setBanner(`已提交 ${submitted} 个草稿升正片（原草稿已保留）；${failures.length} 个失败（${failures[0]}）。`);
  else if (submitted) setBanner(`已将 ${submitted} 个草稿视频提交升级为正片（原草稿已保留）。`);
  else setBanner(failures[0] ?? "没有可升级的草稿视频。");
}

/**
 * 局部重绘/扩图提交（zhiying:canvas-inpaint / zhiying:canvas-outpaint）：mask 上传
 * 完成后 headless 提交 edits（image=源图资产 + mask），结果落新节点（与变体同链路）。
 * ratio/modelId/label 可选，默认值保持原局部重绘行为。
 */
export async function submitInpaintGeneration(
  { projectId, setBanner, applyComposerSubmission }: {
    projectId?: string;
    setBanner: (message: string) => void;
    applyComposerSubmission: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string) => void;
  },
  input: {
    nodeId: string;
    prompt: string;
    sourceAssetId: string;
    maskAssetId: string;
    /** 产物比例（扩图按目标画布比例传）；默认 16:9 */
    ratio?: string;
    /** 调用方已选定的模型（扩图 G8 优先 gpt-image*）；缺省自动取首个 enabled */
    modelId?: string;
    /** banner 前缀；默认「局部重绘」 */
    label?: string;
  },
) {
  const label = input.label ?? "局部重绘";
  let modelId = input.modelId;
  if (!modelId) {
    try {
      const models = await listComposerModels("image");
      modelId = models.find((model) => model.enabled)?.id;
    } catch { /* 沿用后端默认路由 */ }
  }
  const draft: ComposerDraft = {
    schemaVersion: "1",
    projectId: projectId && projectId !== "local-canvas" ? projectId : "local-canvas",
    nodeId: input.nodeId,
    nodeKind: "image",
    modality: "image",
    operation: "generate",
    prompt: input.prompt,
    references: [],
    modelId,
    parameters: {
      image: {
        ratio: input.ratio ?? "16:9",
        resolution: "1k",
        count: 1,
        sourceAssetIds: [input.sourceAssetId],
        maskAssetId: input.maskAssetId,
      },
      autoValidateAssets: true,
      autoLinkReferences: true,
    },
    clientRequestId: `inpaint_${input.nodeId}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`,
  };
  try {
    const quote = await quoteComposer(draft);
    const result = await submitComposer(quote.quoteId, draft);
    applyComposerSubmission(input.nodeId as WorkflowNodeId, result, input.prompt);
    setBanner(`${label}已提交，生成中。`);
  } catch (error) {
    setBanner(`${label}提交失败：` + (error instanceof Error ? error.message : "请重试"));
  }
}

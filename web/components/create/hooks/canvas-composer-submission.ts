import type { Dispatch, SetStateAction } from "react";
import {
  addWorkflowNode,
  connectWorkflowNodes,
  createTextNodeContent,
  getImageContentAssets,
  getImageContentStatus,
  getRichTextDocument,
  getTextContentPlainText,
  parseMarkdownToRichText,
  type NodeContent,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { getIncomingComposerReferences } from "@/components/canvas/composer-reference-utils";
import { getSpawnPosition } from "../canvas/canvas-utils";
import { hydrateSubmissionMedia } from "./canvas-submission-hydration";

export type ComposerSubmissionOptions = {
  imageIndex?: number;
  draft?: Omit<ComposerDraft, "clientRequestId">;
  /** 显式派生（dec_1DE650D7）：用户在 Composer 选「生成到新节点」，
   *  不看完稿内容直接派生结果节点；隐式 D2 分支仍要求源节点已有完稿。 */
  deriveToNewNode?: boolean;
};

type Args = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setComposerNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setBanner: (value: string) => void;
};

function imageCountOf(node: WorkflowNode) {
  const content = node.content?.kind === "image" ? node.content : null;
  const value = Number(content?.count ?? node.config.imageCount);
  return value === 2 || value === 4 ? value : 1;
}

function imageNodeStatus(assets: ReturnType<typeof getImageContentAssets>): WorkflowNode["status"] {
  if (!assets.length) return "default";
  const status = getImageContentStatus(assets);
  return status === "loading" ? "generating" : status === "error" ? "error" : "success";
}

function makeImageSlots(count: number, status: "loading" | "error", errorDetails?: string) {
  return Array.from({ length: count }, () => ({
    url: "",
    status,
    ...(errorDetails ? { errorDetails } : {}),
  }));
}

type ImageDraftParameters = {
  ratio?: string;
  resolution?: "1k" | "2k" | "4k";
  count?: number;
  referenceStrength?: number;
};

type VideoDraftParameters = {
  ratio?: string;
  quality?: string;
  durationSeconds?: number;
  generateAudio?: boolean;
  count?: number;
};

function persistGenerationSettings(content: NodeContent | undefined, draft?: Omit<ComposerDraft, "clientRequestId">): NodeContent | undefined {
  if (!content || !draft) return content;
  if (content.kind === "image") {
    const image = draft.parameters.image as ImageDraftParameters | undefined;
    return {
      ...content,
      model: draft.modelId ?? content.model,
      ratio: image?.ratio ?? content.ratio,
      resolution: image?.resolution ?? content.resolution,
      count: image?.count ?? content.count,
      referenceStrength: image && "referenceStrength" in image ? image.referenceStrength : content.referenceStrength,
    };
  }
  if (content.kind === "video") {
    const video = draft.parameters.video as VideoDraftParameters | undefined;
    const generationType = draft.parameters.generationType;
    return {
      ...content,
      model: draft.modelId ?? content.model,
      generationType: typeof generationType === "string" ? generationType as typeof content.generationType : content.generationType,
      settings: video ? { ...content.settings, ...video } : content.settings,
    };
  }
  if (content.kind === "audio") return { ...content, model: draft.modelId ?? content.model };
  return content;
}

function ensureImageSlots(assets: ReturnType<typeof getImageContentAssets>, count: number) {
  return assets.length >= count
    ? assets
    : [...assets, ...makeImageSlots(count - assets.length, "loading")];
}

function imageSubmissionState(node: WorkflowNode, submission: ComposerSubmission, prompt: string, imageIndex?: number) {
  const existing = node.content?.kind === "image" ? node.content : { kind: "image" as const };
  const existingAssets = getImageContentAssets(existing.urls);
  const count = Math.max(imageCountOf(node), imageIndex === undefined ? 0 : imageIndex + 1);
  const errorDetails = submission.error?.message?.trim() || "生成失败";
  let assets = existingAssets;
  let assetIds = existing.assetIds;

  if (submission.status === "queued" || submission.status === "running") {
    assets = imageIndex === undefined
      ? (existingAssets.length
        ? ensureImageSlots(existingAssets, count).slice(0, count)
        : makeImageSlots(count, "loading"))
      : ensureImageSlots(existingAssets, count).map((asset, index) => index === imageIndex
        ? { ...asset, status: "loading" as const, errorDetails: undefined }
        : asset);
  } else if (submission.status === "failed") {
    const slots = existingAssets.length ? ensureImageSlots(existingAssets, count) : makeImageSlots(count, "error", errorDetails);
    assets = imageIndex === undefined
      ? slots.map((asset) => ({ ...asset, status: "error" as const, errorDetails }))
      : slots.map((asset, index) => index === imageIndex
        ? { ...asset, status: "error" as const, errorDetails }
        : asset);
  } else if (submission.status === "succeeded") {
    const resultIds = submission.result?.assetIds?.filter(Boolean) ?? [];
    if (imageIndex !== undefined) {
      const slots = ensureImageSlots(existingAssets, count);
      const nextIds = [...(assetIds ?? [])];
      while (nextIds.length < slots.length) nextIds.push("");
      nextIds[imageIndex] = resultIds[0] ?? "";
      assetIds = nextIds;
      assets = slots.map((asset, index) => index === imageIndex
        ? {
            ...asset,
            url: "",
            status: resultIds[0] ? "success" as const : "error" as const,
            errorDetails: resultIds[0] ? undefined : errorDetails,
          }
        : asset);
    } else {
      const outputCount = Math.max(count, resultIds.length);
      assets = Array.from({ length: outputCount }, (_, index) => resultIds[index]
        ? { url: "", status: "success" as const }
        : { url: "", status: "error" as const, errorDetails });
      assetIds = resultIds.length ? resultIds : assetIds;
    }
  }

  const status = submission.status === "queued" || submission.status === "running"
    ? "generating"
    : imageNodeStatus(assets);
  const content: NodeContent = {
    ...existing,
    prompt,
    taskId: submission.taskId,
    submissionId: submission.submissionId,
    status: submission.status,
    progress: submission.progress,
    count,
    url: assets.find((asset) => asset.url)?.url ?? existing.url,
    urls: assets.length ? assets : undefined,
    assetIds,
  };
  return { content, status, errorDetails: status === "error" ? errorDetails : undefined, assetIds };
}

/** 派生语义（D2）：只有这些 kind 承接生成结果，可派生同类型结果节点。 */
const DERIVABLE_KINDS = new Set(["image", "video", "audio", "text"]);

/** 节点是否已有"完稿内容"——有新内容时才需要派生，空节点/纯加载态写回自身。 */
function hasCompletedContent(node: WorkflowNode): boolean {
  const content = node.content;
  if (!content) return false;
  if (content.kind === "image") {
    return getImageContentAssets(content.urls).some((asset) => asset.status === "success")
      || Boolean(content.url || content.base64 || content.assetIds?.length);
  }
  if (content.kind === "video") return Boolean(content.videoUrl || content.assetIds?.length);
  if (content.kind === "audio") return Boolean(content.audioUrl || content.base64 || content.assetIds?.length);
  if (content.kind === "text") return Boolean(getTextContentPlainText(content).trim());
  return false;
}

/**
 * 有内容节点收到新 submission → 右侧派生同类型结果节点 + result 边（原件永不覆盖）。
 * 记账（D3）：config.derivedFrom 源节点 + referenceNodeIds 上游引用列表；
 * 同时清掉源节点的编辑意图（config.sourceAssetIds）——派生已发生，意图不再驻留。
 * 返回新节点 id；不适用返回 null。
 */
function spawnGenerationResultNode(
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>,
  workflow: WorkflowDocument,
  source: WorkflowNode,
): WorkflowNodeId | null {
  const kind = source.kind as "image" | "video" | "audio" | "text";
  const references = getIncomingComposerReferences(source, workflow.edges, new Map(workflow.nodes.map((item) => [item.id, item])));
  const inserted = addWorkflowNode(workflow, kind, getSpawnPosition(kind, source, workflow), {
    title: `${source.title} · 生成`,
    status: "generating",
    config: {
      derivedFrom: source.id,
      referenceNodeIds: references.map((reference) => reference.sourceNodeId),
    },
  });
  if (!inserted.nodeId) return null;
  const wired = connectWorkflowNodes(inserted.workflow, source.id, inserted.nodeId, "result");
  const nextWorkflow = wired.edgeId ? wired.workflow : inserted.workflow;
  setWorkflow({
    ...nextWorkflow,
    nodes: nextWorkflow.nodes.map((item) => item.id === source.id
      ? { ...item, config: Object.fromEntries(Object.entries(item.config ?? {}).filter(([key]) => key !== "sourceAssetIds")) }
      : item),
  });
  return inserted.nodeId;
}

/** 哪个节点持有该 submissionId（轮询按 content.submissionId 路由的同一约定）。 */
function submissionOwnerId(workflow: WorkflowDocument, submissionId: string | undefined): WorkflowNodeId | null {
  if (!submissionId) return null;
  const owner = workflow.nodes.find((node) => node.content && "submissionId" in node.content && node.content.submissionId === submissionId);
  return owner?.id ?? null;
}

export function applyComposerSubmissionImpl(
  { workflow, setWorkflow, setComposerNodeId, setBanner }: Args,
  nodeId: WorkflowNodeId,
  submission: ComposerSubmission,
  prompt: string,
  options?: ComposerSubmissionOptions,
) {
  const submitted = submission.status === "queued" || submission.status === "running" || submission.status === "succeeded";
  const hasTextResult = submission.status === "succeeded"
    && (Boolean(submission.result?.markdown?.trim()) || Boolean(submission.result?.richText));
  const assetIds = submission.result?.assetIds?.filter(Boolean) ?? [];

  // D2 派生语义：有完稿内容的节点收到"别人的"新 submission → 右侧派生结果节点；
  // 或用户显式选「生成到新节点」（deriveToNewNode）→ 无条件派生。
  // 本次及后续写入全部落到新节点（轮询按 content.submissionId 路由自然跟上）。
  // 幂等守卫：submissionId 已被某节点持有时，说明派生已发生——把游离的 apply
  // 重定向回持有者节点，绝不二次派生。imageIndex 槽位重试是同一节点的局部
  // 状态更新，不派生。
  let targetNodeId = nodeId;
  const ownerId = submissionOwnerId(workflow, submission.submissionId);
  const source = workflow.nodes.find((node) => node.id === nodeId);
  if (ownerId && ownerId !== nodeId) {
    targetNodeId = ownerId;
  } else if (!ownerId && source && options?.imageIndex === undefined && submitted && DERIVABLE_KINDS.has(source.kind) && (options?.deriveToNewNode === true || hasCompletedContent(source))) {
    targetNodeId = spawnGenerationResultNode(setWorkflow, workflow, source) ?? nodeId;
  }

  setWorkflow((current) => {
    const target = current.nodes.find((node) => node.id === targetNodeId);
    if (!target) return current;
    let nextStatus: WorkflowNode["status"] = submission.status === "queued" || submission.status === "running"
      ? "generating"
      : submission.status === "succeeded" ? "success"
        : submission.status === "failed" ? "error"
          : "default";
    let content = target.content;
    let errorDetails: string | undefined = submission.status === "failed"
      ? submission.error?.message?.trim() || "生成失败"
      : undefined;
    if (submission.status === "cancelled") {
      content = target.content;
      nextStatus = "default";
    } else if (target.kind === "image") {
      const image = imageSubmissionState(target, submission, prompt, options?.imageIndex);
      content = { ...image.content, prompt } as NodeContent;
      nextStatus = image.status === "default" ? nextStatus : image.status;
      errorDetails = image.errorDetails;
    } else if (target.kind === "text" && (submission.status === "queued" || submission.status === "running")) {
      const existing = target.content?.kind === "text" ? target.content : { kind: "text" as const, body: "" };
      content = { ...existing, status: submission.status, progress: submission.progress ?? 0, submissionId: submission.submissionId };
    } else if (target.kind === "text" && submission.status === "succeeded") {
      const result = submission.result;
      if (result?.richText && typeof result.richText === "object") {
        content = { ...createTextNodeContent(result.richText as ReturnType<typeof getRichTextDocument>), prompt, status: submission.status, progress: submission.progress ?? 100, submissionId: submission.submissionId };
      } else if (result?.markdown?.trim()) {
        content = { ...createTextNodeContent(parseMarkdownToRichText(result.markdown)), prompt, status: submission.status, progress: submission.progress ?? 100, submissionId: submission.submissionId };
      }
    } else if (target.kind === "text" && submission.status === "failed") {
      const existing = target.content?.kind === "text" ? target.content : { kind: "text" as const, body: "" };
      content = { ...existing, prompt, status: submission.status, progress: submission.progress ?? 0, submissionId: submission.submissionId };
    } else if (target.kind === "video" || target.kind === "audio") {
      const existing = (target.content?.kind === target.kind ? target.content : { kind: target.kind }) as NodeContent;
      content = {
        ...existing,
        ...(target.kind === "audio" ? { text: prompt } : { prompt }),
        taskId: submission.taskId,
        submissionId: submission.submissionId,
        status: submission.status,
        progress: submission.progress,
        assetIds: assetIds.length ? assetIds : (existing as { assetIds?: string[] }).assetIds,
      } as NodeContent;
    }
    if (submission.status !== "cancelled") content = persistGenerationSettings(content, options?.draft);
    if (target.status === nextStatus && JSON.stringify(content) === JSON.stringify(target.content ?? null) && target.errorDetails === errorDetails) return current;
    return {
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => node.id === targetNodeId
        ? { ...node, status: nextStatus, content, errorDetails }
        : node),
    };
  });
  if (submitted || submission.status === "cancelled") setComposerNodeId((current) => current === nodeId || current === targetNodeId ? null : current);
  if (hasTextResult) setBanner("文本已生成并写回当前节点。");
  if (submission.status === "succeeded" && assetIds.length) {
    const target = workflow.nodes.find((item) => item.id === targetNodeId);
    hydrateSubmissionMedia({ workflow, setWorkflow, setBanner }, targetNodeId, assetIds, prompt, {
      expectedCount: (target ?? source)?.kind === "image" ? imageCountOf((target ?? source)!) : undefined,
      imageIndex: options?.imageIndex,
    });
    if (targetNodeId !== nodeId) setBanner("生成结果已派生到新节点（原节点保留）。");
  }
}

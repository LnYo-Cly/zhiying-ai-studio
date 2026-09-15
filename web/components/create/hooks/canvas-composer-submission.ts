import type { Dispatch, SetStateAction } from "react";
import {
  createTextNodeContent,
  getImageContentAssets,
  getImageContentStatus,
  getRichTextDocument,
  parseMarkdownToRichText,
  type NodeContent,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { hydrateSubmissionMedia } from "./canvas-submission-hydration";
import { spawnEditResultNode } from "./canvas-node-media-actions";

export type ComposerSubmissionOptions = {
  imageIndex?: number;
  draft?: Omit<ComposerDraft, "clientRequestId">;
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
  setWorkflow((current) => {
    const target = current.nodes.find((node) => node.id === nodeId);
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
      nodes: current.nodes.map((node) => node.id === nodeId
        ? { ...node, status: nextStatus, content, errorDetails }
        : node),
    };
  });
  if (submitted || submission.status === "cancelled") setComposerNodeId((current) => current === nodeId ? null : current);
  if (hasTextResult) setBanner("文本已生成并写回当前节点。");
  if (submission.status === "succeeded" && assetIds.length) {
    const source = workflow.nodes.find((item) => item.id === nodeId);
    const isEdit = Array.isArray(source?.config?.sourceAssetIds) && (source?.config?.sourceAssetIds as string[]).length > 0;
    if (isEdit && source) {
      const spawned = spawnEditResultNode(setWorkflow, workflow, nodeId, source.title);
      if (spawned) {
        hydrateSubmissionMedia({ workflow, setWorkflow, setBanner }, spawned as WorkflowNodeId, assetIds, prompt);
        setBanner("编辑结果已生成到新节点（原图保留）。");
        return;
      }
    }
    hydrateSubmissionMedia({ workflow, setWorkflow, setBanner }, nodeId, assetIds, prompt, {
      expectedCount: source?.kind === "image" ? imageCountOf(source) : undefined,
      imageIndex: options?.imageIndex,
    });
  }
}

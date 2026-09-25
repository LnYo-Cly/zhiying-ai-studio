import { quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getIncomingComposerReferences, withMaterialSummary } from "@/components/canvas/composer-reference-utils";

/**
 * G14 生成本编：草稿视频节点上的「生成本编」按钮 → window 事件 → 以正片参数
 * （finalModelId/finalQuality，草稿提交时记入 content）headless 提交。
 * 结果走 applyComposerSubmission(deriveToNewNode) → G2 语义落右侧新节点：
 * 草稿保留、prompt 与入边素材继承、generate-once。
 */

export const VIDEO_FINAL_CUT_EVENT = "zhiying:video-final-cut";

type ApplySubmission = (
  nodeId: WorkflowNodeId,
  submission: ComposerSubmission,
  prompt: string,
  options?: { draft?: Omit<ComposerDraft, "clientRequestId">; deriveToNewNode?: boolean },
) => void;

export function buildFinalCutDraft(nodeId: WorkflowNodeId, workflow: WorkflowDocument): { draft: ComposerDraft; prompt: string } | null {
  const node = workflow.nodes.find((item) => item.id === nodeId);
  const content = node?.content?.kind === "video" ? node.content : undefined;
  if (!node || !content?.draft) return null;
  const references = getIncomingComposerReferences(node, workflow.edges, new Map(workflow.nodes.map((item) => [item.id, item])));
  const prompt = content.prompt ?? "";
  const draft: ComposerDraft = {
    schemaVersion: "1",
    projectId: workflow.projectId || "local-canvas",
    nodeId: node.id,
    nodeKind: "video",
    modality: "video",
    operation: "generate",
    prompt: withMaterialSummary(prompt, references),
    references,
    modelId: content.finalModelId ?? content.model,
    parameters: {
      generationType: content.generationType ?? "text-to-video",
      video: {
        ratio: content.settings?.ratio ?? "16:9",
        quality: content.finalQuality ?? "1080p",
        durationSeconds: content.settings?.durationSeconds ?? 5,
        generateAudio: content.settings?.generateAudio ?? true,
        count: content.settings?.count ?? 1,
      },
      autoValidateAssets: true,
      autoLinkReferences: true,
    },
    clientRequestId: `final_${node.id}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`,
  };
  return { draft, prompt };
}

export function attachVideoFinalCutListener(args: {
  workflow: WorkflowDocument;
  setBanner: (message: string) => void;
  applyComposerSubmission: ApplySubmission;
}) {
  const onFinalCut = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string }>).detail;
    const built = detail?.nodeId ? buildFinalCutDraft(detail.nodeId as WorkflowNodeId, args.workflow) : null;
    if (!built) return;
    const { draft, prompt } = built;
    const nodeId = detail!.nodeId as WorkflowNodeId;
    args.setBanner("生成本编：已按草稿参数提交正片生成。");
    void (async () => {
      try {
        const quote = await quoteComposer(draft);
        const result = await submitComposer(quote.quoteId, draft);
        args.applyComposerSubmission(nodeId, result, prompt, { draft, deriveToNewNode: true });
      } catch (error) {
        args.applyComposerSubmission(nodeId, {
          submissionId: "",
          status: "failed",
          modality: "video",
          reservedCredits: 0,
          error: { code: "submission_submit_failed", message: error instanceof Error ? error.message : "提交失败" },
        }, prompt, { draft, deriveToNewNode: true });
        args.setBanner("生成本编提交失败：" + (error instanceof Error ? error.message : "请重试"));
      }
    })();
  };
  window.addEventListener(VIDEO_FINAL_CUT_EVENT, onFinalCut);
  return () => window.removeEventListener(VIDEO_FINAL_CUT_EVENT, onFinalCut);
}

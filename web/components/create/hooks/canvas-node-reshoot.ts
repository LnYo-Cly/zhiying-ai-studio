import { listComposerModels, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerModality, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { getWorkflowNode, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getIncomingComposerReferences, withMaterialSummary } from "@/components/canvas/composer-reference-utils";
import { resolveEditSources } from "@/components/canvas/node-local-composer-types";

/**
 * LibTV1.5 节点动作条「重拍/重渲」（zhiying:node-reshoot，media-node-toolbar 派发）：
 * 沿用节点已落盘的生成参数（prompt/settings/generationType/入边引用）headless 重提。
 * 非破坏语义由 applyComposerSubmission 的 D2 分支承担：有完稿内容 → 右侧派生
 * 结果节点；失败/空节点 → 原位重试（即「修复」路径）。真实 quote→submit→轮询链。
 */
export const NODE_RESHOOT_EVENT = "zhiying:node-reshoot";

/** 同参数重拍 draft 组装（纯函数，测试面）：非图/视频节点、缺 prompt 且无入边引用 → null。 */
export function buildNodeReshootDraft(
  workflow: WorkflowDocument,
  node: WorkflowNode,
): { draft: ComposerDraft; prompt: string } | null {
  if (node.kind !== "image" && node.kind !== "video") return null;
  const image = node.content?.kind === "image" ? node.content : null;
  const video = node.content?.kind === "video" ? node.content : null;
  const prompt = (image?.prompt ?? video?.prompt ?? "").trim();
  const references = getIncomingComposerReferences(node, workflow.edges, new Map(workflow.nodes.map((item) => [item.id, item])));
  if (!prompt && !references.length) return null;
  const modality = node.kind as ComposerModality;
  return {
    prompt,
    draft: {
      schemaVersion: "1",
      projectId: workflow.projectId && workflow.projectId !== "local-canvas" ? workflow.projectId : "local-canvas",
      nodeId: node.id,
      nodeKind: modality,
      modality,
      operation: "generate",
      // G9：入边素材摘要前置一行（LibTV1.5 素材职责 note 随摘要进 prompt）。
      prompt: withMaterialSummary(prompt, references),
      references,
      modelId: image?.model ?? video?.model,
      parameters: {
        generationType: video?.generationType,
        image: node.kind === "image"
          ? {
              ratio: image?.ratio ?? "16:9",
              resolution: image?.resolution ?? "1k",
              count: image?.count ?? 1,
              referenceStrength: image?.referenceStrength,
              sourceAssetIds: resolveEditSources(node, workflow.nodes, references),
            }
          : undefined,
        video: node.kind === "video"
          ? {
              ratio: video?.settings?.ratio ?? "16:9",
              quality: video?.settings?.quality ?? "720p",
              durationSeconds: video?.settings?.durationSeconds ?? 5,
              generateAudio: video?.settings?.generateAudio ?? true,
              count: video?.settings?.count ?? 1,
            }
          : undefined,
        autoValidateAssets: true,
        autoLinkReferences: true,
      },
      clientRequestId: `reshoot_${node.id}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`,
    },
  };
}

export function attachNodeReshootListener(args: {
  workflow: WorkflowDocument;
  setBanner: (message: string) => void;
  applyComposerSubmission: (
    nodeId: WorkflowNodeId,
    submission: ComposerSubmission,
    prompt: string,
    options?: { draft?: Omit<ComposerDraft, "clientRequestId"> },
  ) => void;
}): () => void {
  const { workflow, setBanner, applyComposerSubmission } = args;
  const onReshoot = (event: Event) => {
    const nodeId = (event as CustomEvent<{ nodeId?: string }>).detail?.nodeId as WorkflowNodeId | undefined;
    const source = nodeId ? getWorkflowNode(workflow, nodeId) : undefined;
    if (!source || (source.kind !== "image" && source.kind !== "video")) return;
    if (source.status === "generating") { args.setBanner("节点正在生成中，请稍后再重拍。"); return; }
    void (async () => {
      try {
        let modelId = source.content && "model" in source.content ? source.content.model : undefined;
        if (!modelId) {
          try {
            modelId = (await listComposerModels(source.kind as ComposerModality)).find((model) => model.enabled)?.id;
          } catch { /* 沿用后端默认路由 */ }
        }
        const built = buildNodeReshootDraft(workflow, source);
        if (!built) { setBanner("该节点没有可复用的生成参数（缺少提示词或引用）。"); return; }
        const draft = modelId ? { ...built.draft, modelId } : built.draft;
        const quote = await quoteComposer(draft);
        const submission = await submitComposer(quote.quoteId, draft);
        // {draft} 传参让 persistGenerationSettings 回写本次参数；派生与否走 D2 通用判定。
        applyComposerSubmission(source.id, submission, built.prompt, { draft });
        setBanner(`已提交「${source.title}」的重拍，原结果保留。`);
      } catch (error) {
        setBanner("重拍提交失败：" + (error instanceof Error ? error.message : "请重试"));
      }
    })();
  };
  window.addEventListener(NODE_RESHOOT_EVENT, onReshoot);
  return () => window.removeEventListener(NODE_RESHOOT_EVENT, onReshoot);
}

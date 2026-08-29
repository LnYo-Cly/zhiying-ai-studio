import type { Dispatch, SetStateAction } from "react";
import { listComposerModels, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { addWorkflowNode, connectWorkflowNodes, createWorkflowId, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getSpawnPosition } from "../canvas/canvas-utils";

/**
 * 便宜试错阶梯——候选「精修高清」（zhiying:canvas-upscale-candidate，shot-candidate-strip 派发）：
 * 低档快出的候选选定后一键 2k 精修，headless 提交 edits（源图=候选资产，无 mask），
 * 结果 spawn 新 image 节点：有 script 链（result 边 script→候选，note=shotId）则新节点
 * 挂回同一镜候选列（scriptShotMedia 按 note 回查，候选条自动多一缩略）；否则 reference
 * 边回源节点（同 spawnEditResultNode 模式）。监听挂在 attachImageEditListeners（与局部重绘同一挂载点）。
 */

/** 与画布卡片 hd preset（workflow-node-card.tsx「高清」）同文案；抽常量供两侧收敛。 */
export const HD_UPSCALE_PROMPT = "提升这张图的分辨率与细节清晰度，保持构图、人物与风格完全不变";

export function attachUpscaleCandidateListener(args: {
  workflow: WorkflowDocument;
  setBanner: (message: string) => void;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  applyComposerSubmission: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string) => void;
}) {
  const onUpscale = async (event: Event) => {
    const detail = (event as CustomEvent<{ sourceNodeId?: string }>).detail;
    if (!detail?.sourceNodeId) return;
    const source = args.workflow.nodes.find((item) => item.id === detail.sourceNodeId);
    const sourceContent = source?.content?.kind === "image" ? source.content : undefined;
    const sourceAssetId = sourceContent?.assetIds?.[0];
    if (!source || source.kind !== "image" || !sourceAssetId) {
      args.setBanner("精修高清需要已入库的图片候选。");
      return;
    }
    // script 链回查：候选由 script spawn 而来（result 边 script→候选，note=shotId）。
    const linkEdge = args.workflow.edges.find((e) =>
      e.kind === "result" && e.target.nodeId === source.id
      && args.workflow.nodes.some((n) => n.id === e.source.nodeId && n.kind === "script"));
    const scriptNodeId = linkEdge ? (linkEdge.source.nodeId as WorkflowNodeId) : undefined;
    const shotId = linkEdge?.note;
    const scriptNode = scriptNodeId ? args.workflow.nodes.find((item) => item.id === scriptNodeId) : undefined;
    const scriptContent = scriptNode?.content?.kind === "script" && "scenes" in scriptNode.content ? scriptNode.content : undefined;
    const ratio = scriptContent?.aspectRatio ?? sourceContent.ratio ?? "16:9";
    // 节点创建在函数式更新内基于 current（并发 spawn 不共享过期快照）；nodeId 预生成供提交链路同步持有。
    const nodeId = createWorkflowId("node") as WorkflowNodeId;
    args.setWorkflow((current) => {
      const src = current.nodes.find((item) => item.id === source.id);
      if (!src) return current;
      let insert;
      if (scriptNodeId) {
        const target = current.nodes.find((item) => item.id === scriptNodeId);
        if (!target) return current;
        // 候选列下一格（script 节点下方两列交错，index = 已有 result 边数，同 canvas-script-spawn）。
        const index = current.edges.filter((e) => e.source.nodeId === scriptNodeId && e.kind === "result").length;
        insert = { x: target.box.x + (index % 2 === 0 ? -180 : 180), y: target.box.y + target.box.height + 80 + index * 320 };
      } else {
        insert = getSpawnPosition("image", src, current);
      }
      const inserted = addWorkflowNode(current, "image", insert, {
        title: `${src.title} · 精修`,
        status: "generating",
        content: { kind: "image", prompt: HD_UPSCALE_PROMPT },
      });
      if (!inserted.nodeId) return current;
      // addWorkflowNode 不支持注入 id：追加后覆写为预生成 id。
      const renamed = inserted.workflow.nodes.map((node) => node.id === inserted.nodeId ? { ...node, id: nodeId } : node);
      const wired = connectWorkflowNodes(
        { ...inserted.workflow, nodes: renamed },
        (scriptNodeId ?? src.id) as WorkflowNodeId,
        nodeId,
        scriptNodeId ? "result" : "reference",
      );
      // result 边 note 覆写为 shotId（候选回查键，同 canvas-script-spawn）。
      return wired.edgeId && scriptNodeId && shotId
        ? { ...wired.workflow, edges: wired.workflow.edges.map((edge) => edge.id === wired.edgeId ? { ...edge, note: shotId } : edge) }
        : wired.workflow;
    });
    try {
      let modelId: string | undefined;
      try {
        const models = await listComposerModels("image");
        modelId = models.find((model) => model.enabled)?.id;
      } catch { /* 沿用后端默认路由 */ }
      const draft: ComposerDraft = {
        schemaVersion: "1",
        projectId: args.workflow.projectId && args.workflow.projectId !== "local-canvas" ? args.workflow.projectId : "local-canvas",
        nodeId,
        nodeKind: "image",
        modality: "image",
        operation: "generate",
        prompt: HD_UPSCALE_PROMPT,
        references: [],
        modelId,
        parameters: {
          image: { ratio, resolution: "2k", count: 1, sourceAssetIds: [sourceAssetId] },
          autoValidateAssets: true,
          autoLinkReferences: true,
        },
        clientRequestId: `hd_${source.id}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`,
      };
      const quote = await quoteComposer(draft);
      const result = await submitComposer(quote.quoteId, draft);
      args.applyComposerSubmission(nodeId, result, draft.prompt ?? "");
      args.setBanner("精修高清已提交，生成中。");
    } catch (error) {
      args.setWorkflow((current) => ({
        ...current,
        nodes: current.nodes.map((item) => item.id === nodeId ? { ...item, status: "error" as const } : item),
      }));
      args.setBanner("精修高清提交失败：" + (error instanceof Error ? error.message : "请重试"));
    }
  };
  window.addEventListener("zhiying:canvas-upscale-candidate", onUpscale);
  return () => window.removeEventListener("zhiying:canvas-upscale-candidate", onUpscale);
}

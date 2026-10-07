/**
 * 扩图事件（zhiying:canvas-outpaint）→ 布局合成 → 双资产上传 → headless 提交
 * edits（gpt-image 优先，无则照常提交并提示效果不保证；结果落新节点）。
 * 监听挂在 canvas-node-media-actions 的 attachImageEditListeners（与局部重绘同一挂载点）。
 */
import type { Dispatch, SetStateAction } from "react";
import { createProjectAsset, uploadProjectAssetFile } from "@/lib/zhiying/library-asset-api";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { composeOutpaint, loadImage, outpaintLayout, outpaintRatio, type OutpaintMode } from "@/lib/zhiying/outpaint-compose";
import { submitInpaintGeneration } from "../canvas/run-selection-generation";
import { getImageContentUrls, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { attachImageViewNodeListeners } from "../canvas/nodes/image/image-view-node-actions";

export function attachOutpaintListener(args: {
  workflow: WorkflowDocument;
  setBanner: (message: string) => void;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  applyComposerSubmission: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string) => void;
}) {
  // 图片查看/本地变换节点动作（全景/调色/对比 + 裁剪/宫格/尺寸/标注）同挂载点：
  // attachImageEditListeners → 本函数（含入边→content.data 物化 reconcile）。
  const detachImageViewNodes = attachImageViewNodeListeners(args);
  const onOutpaint = async (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; mode?: string }>).detail;
    if (!detail?.nodeId || !detail.mode) return;
    const mode = detail.mode as OutpaintMode;
    const node = args.workflow.nodes.find((item) => item.id === detail.nodeId);
    const imageUrl = node?.content?.kind === "image"
      ? (node.content.url ?? getImageContentUrls(node.content.urls)[0] ?? null)
      : null;
    if (!imageUrl) { args.setBanner("扩图失败：节点没有图片。"); return; }
    const projectId = args.workflow.projectId && args.workflow.projectId !== "local-canvas" ? args.workflow.projectId : null;
    if (!projectId) { args.setBanner("扩图需要已保存的项目。"); return; }
    try {
      const image = await loadImage(imageUrl);
      const layout = outpaintLayout(image.naturalWidth || 1024, image.naturalHeight || 1024, mode);
      const { sourceBlob, maskBlob } = await composeOutpaint(image, layout);
      const source = await createProjectAsset(projectId, {
        type: "reference_image",
        name: "扩图源图",
        metadata: { role: "outpaint-source", sourceNodeId: detail.nodeId },
      });
      await uploadProjectAssetFile(projectId, source.assetId, sourceBlob, "outpaint-source.png", "original");
      const mask = await createProjectAsset(projectId, {
        type: "reference_image",
        name: "扩图 mask",
        metadata: { role: "outpaint-mask", sourceNodeId: detail.nodeId },
      });
      await uploadProjectAssetFile(projectId, mask.assetId, maskBlob, "outpaint-mask.png", "original");
      // G8：优先 gpt-image*（mask 语义可靠）；无则照常提交，banner 提示效果不保证
      let modelId: string | undefined;
      try {
        const models = await listComposerModels("image");
        modelId = models.find((model) => model.enabled && model.id.startsWith("gpt-image"))?.id;
      } catch { /* 沿用后端默认路由 */ }
      const label = modelId ? "扩图" : "扩图（当前路由渠道可能不支持扩图 mask，效果不保证）";
      // 编辑意图标记：成功后结果落新节点（applyComposerSubmission 的 isEditResult 判定）
      args.setWorkflow((current) => ({
        ...current,
        nodes: current.nodes.map((item) => item.id === detail.nodeId
          ? { ...item, config: { ...item.config, sourceAssetIds: [source.assetId] } } as WorkflowNode
          : item),
      }));
      await submitInpaintGeneration(
        { projectId, setBanner: args.setBanner, applyComposerSubmission: args.applyComposerSubmission },
        {
          nodeId: detail.nodeId,
          prompt: "扩展画面边界，按周边内容与光线自然补全，保持主体、风格与色调不变",
          sourceAssetId: source.assetId,
          maskAssetId: mask.assetId,
          ratio: outpaintRatio(mode, layout.target),
          modelId,
          label,
        },
      );
    } catch (error) {
      args.setBanner("扩图失败：" + (error instanceof Error ? error.message : "请重试"));
    }
  };
  window.addEventListener("zhiying:canvas-outpaint", onOutpaint);
  return () => {
    detachImageViewNodes();
    window.removeEventListener("zhiying:canvas-outpaint", onOutpaint);
  };
}

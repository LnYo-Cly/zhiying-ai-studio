import type { Dispatch, SetStateAction } from "react";
import { addWorkflowNode, connectWorkflowNodes, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { extractVideoFrame } from "@/lib/zhiying/frame-extract";
import { composeTitleCard } from "@/lib/zhiying/title-card";
import { persistCanvasMediaFile } from "@/lib/zhiying/canvas-media-persist";
import { getSpawnPosition } from "../canvas/canvas-utils";

/**
 * LibTV1.5「创意片头」（zhiying:video-title-card，节点工具条「片头」派发）：
 * 首帧 + 片名 → 前端 canvas 模板合成片头图 → 资产 → 图片节点（reference 边回源）。
 * 片头图可作前贴片画面/首帧参考继续走生成链；无动效轨（动画片头需时间线合成面，
 * 本版如实只做帧图+排版）。
 */
export const VIDEO_TITLE_CARD_EVENT = "zhiying:video-title-card";

export function attachVideoTitleCardListener(args: {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setBanner: (message: string) => void;
}): () => void {
  const { workflow, setWorkflow, setSelectedNodeId, setBanner } = args;
  const onTitleCard = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; title?: string }>).detail;
    const source = detail?.nodeId ? workflow.nodes.find((item) => item.id === detail.nodeId) : undefined;
    const videoUrl = source?.content?.kind === "video" ? source.content.videoUrl : undefined;
    const title = detail?.title?.trim();
    if (!source || !videoUrl) { setBanner("该节点没有可截取片头帧的视频内容。"); return; }
    if (!title) { setBanner("请先输入片名。"); return; }
    setBanner("创意片头：正在取首帧并合成…");
    void (async () => {
      try {
        const frame = await extractVideoFrame(videoUrl, 0);
        const composed = await composeTitleCard(frame, title);
        const persisted = await persistCanvasMediaFile(
          workflow.projectId,
          new File([composed], `title-card-${source.id}.jpg`, { type: "image/jpeg" }),
          "image",
        );
        const inserted = addWorkflowNode(workflow, "image", getSpawnPosition("image", source, workflow), {
          title: `${source.title} · 片头「${title.slice(0, 24)}」`,
          status: "success",
          preview: { kind: "image", assets: [persisted.url] },
          content: { kind: "image", url: persisted.url, assetIds: persisted.assetId ? [persisted.assetId] : undefined },
          config: persisted.assetId ? { assetId: persisted.assetId } : {},
        });
        if (!inserted.nodeId) return;
        const wired = connectWorkflowNodes(inserted.workflow, source.id, inserted.nodeId, "reference");
        setWorkflow(wired.edgeId ? wired.workflow : inserted.workflow);
        setSelectedNodeId(inserted.nodeId);
        setBanner("片头图已合成为图片节点，可继续作首帧参考生成片头镜头。");
      } catch (error) {
        setBanner(error instanceof Error ? `片头合成失败：${error.message}` : "片头合成失败。");
      }
    })();
  };
  window.addEventListener(VIDEO_TITLE_CARD_EVENT, onTitleCard);
  return () => window.removeEventListener(VIDEO_TITLE_CARD_EVENT, onTitleCard);
}

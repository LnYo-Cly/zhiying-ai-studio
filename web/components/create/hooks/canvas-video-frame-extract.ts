import type { Dispatch, SetStateAction } from "react";
import { addWorkflowNode, connectWorkflowNodes, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { extractVideoFrame } from "@/lib/zhiying/frame-extract";
import { persistCanvasMediaFile } from "@/lib/zhiying/canvas-media-persist";
import { getSpawnPosition } from "../canvas/canvas-utils";

/** 提帧依赖（Retake ③）：与 MediaActionDeps 同族的写面。 */
type FrameExtractDeps = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setBanner: (value: string) => void;
  projectId: string;
};

/**
 * Retake ③（P-backlog）：视频节点「提帧」（尾帧/任意时刻）——mediabunny 解码 →
 * 上传项目资产 → spawn image 节点（reference 边回源）。产物即普通图候选：
 * 选作下一镜首帧 = 续拍（Extend）；区间首尾两帧 = 首尾帧重拍。
 */
export function attachVideoFrameExtractListener(args: FrameExtractDeps): () => void {
  const { workflow, setWorkflow, setBanner, setSelectedNodeId } = args;
  const onExtract = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId: string; at?: number }>).detail;
    if (!detail?.nodeId) return;
    const source = workflow.nodes.find((item) => item.id === detail.nodeId);
    const videoUrl = source?.content?.kind === "video" ? (source.content as { videoUrl?: string }).videoUrl : undefined;
    if (!videoUrl) { setBanner("该节点没有可解码的视频地址。"); return; }
    const label = source?.title ?? "视频";
    setBanner("正在提取帧…");
    void (async () => {
      try {
        const blob = await extractVideoFrame(videoUrl, detail.at);
        const file = new File([blob], `frame-${detail.nodeId}.jpg`, { type: "image/jpeg" });
        const persisted = await persistCanvasMediaFile(args.projectId, file, "image");
        const inserted = addWorkflowNode(workflow, "image", getSpawnPosition("image", source, workflow), {
          title: `${label} · ${detail.at != null ? `帧 ${detail.at.toFixed(1)}s` : "尾帧"}`,
          status: "success",
          preview: { kind: "image", assets: [persisted.url] },
          config: persisted.assetId ? { assetId: persisted.assetId } : {},
        });
        if (!inserted.nodeId) return;
        const wired = connectWorkflowNodes(inserted.workflow, source!.id, inserted.nodeId, "reference");
        setWorkflow(wired.edgeId ? wired.workflow : inserted.workflow);
        setSelectedNodeId(inserted.nodeId);
        setBanner("帧已提取为图片节点，可将其作为下一镜首帧（续拍）或重拍参考。");
      } catch (error) {
        setBanner(error instanceof Error ? `提帧失败：${error.message}` : "提帧失败。");
      }
    })();
  };
  window.addEventListener("zhiying:video-extract-frame", onExtract as EventListener);
  return () => window.removeEventListener("zhiying:video-extract-frame", onExtract as EventListener);
}

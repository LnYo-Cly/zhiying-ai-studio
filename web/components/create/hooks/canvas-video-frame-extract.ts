import type { Dispatch, SetStateAction } from "react";
import { addWorkflowNode, connectWorkflowNodes, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { extractVideoFrame, extractVideoFrameStrip, type FrameStripSpec } from "@/lib/zhiying/frame-extract";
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

function videoSourceOf(workflow: WorkflowDocument, nodeId: string | undefined): { node: WorkflowNode; videoUrl: string } | null {
  const source = nodeId ? workflow.nodes.find((item) => item.id === nodeId) : undefined;
  const videoUrl = source?.content?.kind === "video" ? (source.content as { videoUrl?: string }).videoUrl : undefined;
  return source && videoUrl ? { node: source, videoUrl } : null;
}

/** 抽出的帧落图片节点 + reference 边回源（产物即可作下一镜首帧/重拍参考的普通图候选）。 */
async function persistFrameNode(args: FrameExtractDeps, source: WorkflowNode, blobs: Blob[], title: string) {
  const { workflow, setWorkflow, setSelectedNodeId } = args;
  const persisted = await Promise.all(blobs.map((blob, index) =>
    persistCanvasMediaFile(args.projectId, new File([blob], `frame-${source.id}-${index}.jpg`, { type: "image/jpeg" }), "image")));
  const urls = persisted.map((item) => item.url);
  const assetIds = persisted.map((item) => item.assetId).filter((id): id is string => Boolean(id));
  const inserted = addWorkflowNode(workflow, "image", getSpawnPosition("image", source, workflow), {
    title,
    status: "success",
    preview: { kind: "image", assets: urls.slice(0, 1) },
    content: {
      kind: "image",
      url: urls[0],
      urls: urls.map((url) => ({ url, status: "success" as const })),
      assetIds: assetIds.length ? assetIds : undefined,
      selectedIndex: 0,
    },
    config: assetIds.length ? { assetId: assetIds[0] } : {},
  });
  if (!inserted.nodeId) return 0;
  const wired = connectWorkflowNodes(inserted.workflow, source.id, inserted.nodeId, "reference");
  setWorkflow(wired.edgeId ? wired.workflow : inserted.workflow);
  setSelectedNodeId(inserted.nodeId);
  return urls.length;
}

/**
 * Retake ③（P-backlog）：视频节点「提帧」（尾帧/任意时刻）——mediabunny 解码 →
 * 上传项目资产 → spawn image 节点（reference 边回源）。产物即普通图候选：
 * 选作下一镜首帧 = 续拍（Extend）；区间首尾两帧 = 首尾帧重拍。
 * LibTV1.5：zhiying:video-extract-frames 按 spec 批量抽帧 → 单节点多帧画廊（逐帧拉片）。
 */
export function attachVideoFrameExtractListener(args: FrameExtractDeps): () => void {
  const { workflow, setBanner } = args;
  const onExtract = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId: string; at?: number }>).detail;
    const hit = videoSourceOf(workflow, detail?.nodeId);
    if (!hit) { setBanner("该节点没有可解码的视频地址。"); return; }
    setBanner("正在提取帧…");
    void (async () => {
      try {
        const blob = await extractVideoFrame(hit.videoUrl, detail!.at);
        const done = await persistFrameNode(args, hit.node, [blob], `${hit.node.title} · ${detail!.at != null ? `帧 ${detail!.at.toFixed(1)}s` : "尾帧"}`);
        if (done) setBanner("帧已提取为图片节点，可将其作为下一镜首帧（续拍）或重拍参考。");
      } catch (error) {
        setBanner(error instanceof Error ? `提帧失败：${error.message}` : "提帧失败。");
      }
    })();
  };
  const onExtractStrip = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; spec?: string }>).detail;
    const hit = videoSourceOf(workflow, detail?.nodeId);
    if (!hit) { setBanner("该节点没有可解码的视频地址。"); return; }
    const spec: FrameStripSpec = detail?.spec === "endpoints" ? "endpoints" : Number(detail?.spec) > 0 ? Number(detail!.spec) : 5;
    setBanner("正在逐帧拉片…");
    void (async () => {
      try {
        const blobs = await extractVideoFrameStrip(hit.videoUrl, spec);
        const count = await persistFrameNode(args, hit.node, blobs, `${hit.node.title} · 拉片帧`);
        if (count) setBanner(`已提取 ${count} 帧为图片节点画廊，可设为参考或逐张查看。`);
      } catch (error) {
        setBanner(error instanceof Error ? `逐帧拉片失败：${error.message}` : "逐帧拉片失败。");
      }
    })();
  };
  window.addEventListener("zhiying:video-extract-frame", onExtract as EventListener);
  window.addEventListener("zhiying:video-extract-frames", onExtractStrip as EventListener);
  return () => {
    window.removeEventListener("zhiying:video-extract-frame", onExtract as EventListener);
    window.removeEventListener("zhiying:video-extract-frames", onExtractStrip as EventListener);
  };
}

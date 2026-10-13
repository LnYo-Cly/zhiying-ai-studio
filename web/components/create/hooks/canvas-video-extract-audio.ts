import type { Dispatch, SetStateAction } from "react";
import { addWorkflowNode, connectWorkflowNodes, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import { requestAudioExtract } from "@/lib/zhiying/audio-extract";
import { toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";
import { getSpawnPosition } from "../canvas/canvas-utils";

type VideoExtractAudioDeps = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setBanner: (value: string) => void;
};

/**
 * 视频「提取音频」：POST 音轨提取 → spawn audio 节点 + 参考边回连。
 * 失败（503 无 ffmpeg / 400 无音轨等）只 banner，不崩不建节点。
 */
export function attachVideoExtractAudioListener(args: VideoExtractAudioDeps): () => void {
  const onExtract = async (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; assetId?: string }>).detail;
    const source = detail?.nodeId ? args.workflow.nodes.find((item) => item.id === detail.nodeId) : undefined;
    if (!source || !detail?.assetId) return;
    args.setBanner("正在提取音频…");
    let extracted: { assetId: string; deliveryUrl?: string | null };
    try {
      extracted = await requestAudioExtract(detail.assetId);
    } catch (error) {
      args.setBanner(`提取音频失败：${error instanceof Error ? error.message : "未知错误"}`);
      return;
    }
    const url = toBrowserAssetUrl((extracted.deliveryUrl || "").trim());
    if (!url) {
      args.setBanner("提取音频失败：存储未返回可访问地址。");
      return;
    }
    args.setWorkflow((current) => {
      const node = current.nodes.find((item) => item.id === source.id);
      if (!node) return current;
      const inserted = addWorkflowNode(current, "audio", getSpawnPosition("audio", node, current), {
        title: `${source.title || "视频"}·音轨`,
        status: "success",
        content: { kind: "audio", audioUrl: url, assetIds: [extracted.assetId] },
      });
      if (!inserted.nodeId) return current;
      // 矩阵禁 video→audio（影策对齐：voice 槽不收视频）；反向 audio→video
      // 落 voice 参考槽（video 收 audio），标题保留派生出处。
      const wired = connectWorkflowNodes(inserted.workflow, inserted.nodeId, source.id, "reference");
      return wired.edgeId ? wired.workflow : inserted.workflow;
    });
    args.setBanner("已提取音频并创建音频节点。");
  };
  window.addEventListener("zhiying:video-extract-audio", onExtract as EventListener);
  return () => window.removeEventListener("zhiying:video-extract-audio", onExtract as EventListener);
}

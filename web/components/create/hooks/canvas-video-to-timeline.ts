import type { Dispatch, SetStateAction } from "react";
import { addWorkflowNode, connectWorkflowNodes, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getSpawnPosition } from "../canvas/canvas-utils";

type VideoToTimelineDeps = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setBanner: (value: string) => void;
};

/**
 * 视频「送往智能剪辑」：截取走时间线（劈切/裁剪/本地导出），本动作只建
 * smart-clip 节点 + 视频边连入，不跳视图（banner 指引双击进时间线）。
 */
export function attachVideoToTimelineListener(args: VideoToTimelineDeps): () => void {
  const onSend = (event: Event) => {
    const nodeId = (event as CustomEvent<{ nodeId?: string }>).detail?.nodeId as WorkflowNodeId | undefined;
    const source = nodeId ? args.workflow.nodes.find((item) => item.id === nodeId) : undefined;
    if (!source || source.content?.kind !== "video" || !source.content.videoUrl) {
      args.setBanner("送往智能剪辑失败：视频节点没有可用视频。");
      return;
    }
    const inserted = addWorkflowNode(args.workflow, "smart-clip", getSpawnPosition("smart-clip", source, args.workflow), {
      title: `${source.title || "视频"}·剪辑`,
    });
    if (!inserted.nodeId) return;
    const wired = connectWorkflowNodes(inserted.workflow, source.id, inserted.nodeId, "reference");
    args.setWorkflow(wired.edgeId ? wired.workflow : inserted.workflow);
    args.setBanner("已送往智能剪辑：双击新节点进时间线劈切/裁剪。");
  };
  window.addEventListener("zhiying:video-to-timeline", onSend as EventListener);
  return () => window.removeEventListener("zhiying:video-to-timeline", onSend as EventListener);
}

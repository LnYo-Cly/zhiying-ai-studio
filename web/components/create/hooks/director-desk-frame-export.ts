import type { Dispatch, SetStateAction } from "react";
import {
  connectWorkflowNodes, getWorkflowNode,
  type WorkflowDocument, type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { withDirectorPromptPrefix } from "@/lib/zhiying/director-prompt-map";
import { promoteCaptureToImageNode, type DirectorCaptureInput } from "./canvas-capture-promote";

/**
 * G15 参考闭环：导演台「导出为参考」→ export.frame 取真实渲染帧 →
 * 升级成画布图片节点（复用截图懒升级链路：reference_image 资产 + result 边回连导演台），
 * 选定的下游视频节点再接一条 reference 边；不选则留孤立节点手动连。
 */
export const DIRECTOR_FRAME_EXPORT_EVENT = "zhiying:director-export-frame";

export function dispatchDirectorFrameExport(detail: {
  directorNodeId: WorkflowNodeId;
  /** 可选：导出后直接接 reference 边的下游视频节点 */
  targetNodeId?: WorkflowNodeId;
  capture: DirectorCaptureInput;
}) {
  window.dispatchEvent(new CustomEvent(DIRECTOR_FRAME_EXPORT_EVENT, { detail }));
}

export function attachDirectorFrameExportListener(args: {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setBanner: (message: string) => void;
}) {
  const onExport = async (event: Event) => {
    const detail = (event as CustomEvent<{
      directorNodeId?: string;
      targetNodeId?: string;
      capture?: DirectorCaptureInput;
    }>).detail;
    if (!detail?.directorNodeId || !detail.capture) return;
    const nodeId = await promoteCaptureToImageNode({
      workflow: args.workflow,
      setWorkflow: args.setWorkflow,
      setBanner: args.setBanner,
      directorNodeId: detail.directorNodeId as WorkflowNodeId,
      capture: detail.capture,
    });
    if (!nodeId) return;
    // Previz → prompt mapping: stamp the 3D-BOX scene layout onto the returned
    // image node so downstream generation keeps subject/shot context.
    const directorProject = getWorkflowNode(args.workflow, detail.directorNodeId as WorkflowNodeId)?.directorProject;
    if (directorProject) {
      args.setWorkflow((current) => ({
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => {
          if (node.id !== nodeId || node.content?.kind !== "image") return node;
          return { ...node, content: { ...node.content, prompt: withDirectorPromptPrefix(node.content.prompt, directorProject) } };
        }),
      }));
    }
    const target = detail.targetNodeId as WorkflowNodeId | undefined;
    const targetNode = target ? getWorkflowNode(args.workflow, target) : undefined;
    const wired = Boolean(target && targetNode?.kind === "video");
    if (target && wired) {
      args.setWorkflow((current) => (
        getWorkflowNode(current, target)?.kind === "video"
          ? connectWorkflowNodes(current, nodeId, target, "reference").workflow
          : current
      ));
    }
    args.setSelectedNodeId(nodeId);
    args.setBanner(wired
      ? `已导出机位参考帧为图片节点，并接入「${targetNode?.title ?? "下游视频"}」。`
      : "已导出机位参考帧为图片节点，可手动连入下游。");
  };
  window.addEventListener(DIRECTOR_FRAME_EXPORT_EVENT, onExport);
  return () => window.removeEventListener(DIRECTOR_FRAME_EXPORT_EVENT, onExport);
}

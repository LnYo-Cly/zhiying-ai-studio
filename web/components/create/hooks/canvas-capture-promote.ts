import type { Dispatch, SetStateAction } from "react";
import { createProjectAsset, uploadProjectAssetFile } from "@/lib/zhiying/library-asset-api";
import {
  addWorkflowNode, connectWorkflowNodes, getWorkflowNode,
  type WorkflowDocument, type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { getSpawnPosition } from "../canvas/canvas-utils";

/** 导演台截图 capture 形态：dataUrl（会话内）或 url（已上传存储）。 */
export type DirectorCaptureInput = { url?: string; dataUrl?: string; fileName: string };

/**
 * 截图懒升级为画布图片节点：fetch 成 Blob → createProjectAsset(reference_image)
 * + uploadProjectAssetFile → image 节点（assetIds 指向新资产）→ result 边回连导演台。
 * 失败 setBanner 报错并返回 null（不吞）。
 */
export async function promoteCaptureToImageNode(args: {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setBanner: (message: string) => void;
  directorNodeId: WorkflowNodeId;
  capture: DirectorCaptureInput;
}): Promise<WorkflowNodeId | null> {
  const { workflow, setWorkflow, setBanner, directorNodeId, capture } = args;
  const source = capture.dataUrl ?? capture.url;
  const director = getWorkflowNode(workflow, directorNodeId);
  const projectId = workflow.projectId && workflow.projectId !== "local-canvas" ? workflow.projectId : null;
  if (!director || !source) { setBanner("截图已失效，未创建构图参考节点。"); return null; }
  if (!projectId) { setBanner("构图参考上传需要已保存的项目。"); return null; }
  try {
    const blob = await (await fetch(source)).blob();
    const asset = await createProjectAsset(projectId, {
      type: "reference_image",
      name: capture.fileName,
      metadata: { role: "director-capture", sourceNodeId: directorNodeId },
    });
    await uploadProjectAssetFile(projectId, asset.assetId, blob, capture.fileName, "original");
    const inserted = addWorkflowNode(workflow, "image", getSpawnPosition("image", director, workflow), {
      title: capture.fileName.replace(/\.[^.]+$/, "").slice(0, 40) || "构图参考",
      status: "success",
      content: { kind: "image", url: source, urls: [source], assetIds: [asset.assetId] },
    });
    if (!inserted.nodeId) throw new Error("画布节点创建失败");
    setWorkflow(connectWorkflowNodes(inserted.workflow, directorNodeId, inserted.nodeId, "result").workflow);
    setBanner(`已将截图升级为构图参考节点：${capture.fileName}`);
    return inserted.nodeId;
  } catch (error) {
    setBanner(`构图参考上传失败：${error instanceof Error ? error.message : "请重试"}`);
    return null;
  }
}

/** 画布层监听（ShotCard 派发 zhiying:promote-capture）：升级完成回发 done 事件（marker 对应）。 */
export function attachCapturePromoteListener(args: {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setBanner: (message: string) => void;
}) {
  const onPromote = async (event: Event) => {
    const detail = (event as CustomEvent<{ marker?: string; directorNodeId?: string; capture?: DirectorCaptureInput }>).detail;
    if (!detail?.marker || !detail.capture) return;
    const nodeId = await promoteCaptureToImageNode({
      workflow: args.workflow,
      setWorkflow: args.setWorkflow,
      setBanner: args.setBanner,
      directorNodeId: detail.directorNodeId as WorkflowNodeId,
      capture: detail.capture,
    });
    window.dispatchEvent(new CustomEvent("zhiying:promote-capture-done", { detail: { marker: detail.marker, nodeId: nodeId ?? null } }));
  };
  window.addEventListener("zhiying:promote-capture", onPromote);
  return () => window.removeEventListener("zhiying:promote-capture", onPromote);
}

import { useCallback, type Dispatch, SetStateAction } from "react";
import {
  appendDirectorVideoExport,
  getWorkflowNode,
  type DirectorProjectSnapshot,
  type WorkflowDocument,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { ENTITLEMENT_DIRECTOR_BOX } from "@/lib/zhiying/entitlements";
import { useEntitlements } from "@/hooks/use-entitlements";
import { withDirectorPromptPrefix } from "@/lib/zhiying/director-prompt-map";
import {
  getDirectorOutputTargetTitle,
  getMutableDownstreamVideoNodeIds,
  getNodeTitle,
} from "../canvas/director-desk-utils";
import { readBlobAsDataUrl, sameDirectorProjectSnapshot, uploadDirectorDeskData } from "../canvas/director-desk-host";
import type {
  DirectorDeskCapture,
  DirectorDeskExportReceipt,
  DirectorDeskReferenceVideo,
  DirectorDeskState,
} from "../canvas/canvas-types";

type Args = {
  workflow: WorkflowDocument;
  workflowRef: { current: WorkflowDocument };
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setSelectedEdgeId: (value: null) => void;
  setMenuOpen: (value: boolean) => void;
  setConnectionDraft: (value: null) => void;
  setDirectorDesk: Dispatch<SetStateAction<DirectorDeskState | null>>;
  setBanner: (value: string) => void;
  exportPromises: Map<string, Promise<DirectorDeskExportReceipt>>;
  buildContext: (workflow: WorkflowDocument, nodeId: WorkflowNodeId) => { inputs: unknown[] };
};

export function useDirectorDesk({
  workflow,
  workflowRef,
  setWorkflow,
  setSelectedNodeId,
  setSelectedEdgeId,
  setMenuOpen,
  setConnectionDraft,
  setDirectorDesk,
  setBanner,
  exportPromises,
  buildContext,
}: Args) {
  // entitlements-v1：director_box_enabled=false 时入口拒开并说明；未解析不封锁。
  const ent = useEntitlements();
  const directorDenied = ent.resolved && !ent.enabled(ENTITLEMENT_DIRECTOR_BOX);
  // 千节点性能 L0：onOpenDirector 直通 WorkflowNodeCard memo 链。
  const openDirectorDesk = useCallback((nodeId: WorkflowNodeId) => {
    if (directorDenied) {
      setBanner("当前套餐未开放 3D-BOX 导演台，升级套餐后可用。");
      return;
    }
    const context = buildContext(workflow, nodeId);
    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    setMenuOpen(false);
    setConnectionDraft(null);
    setDirectorDesk({ nodeId });
    setBanner(`已进入 3D-BOX，已准备 ${context.inputs.length} 个上游资产。`);
  }, [workflow, buildContext, directorDenied, setSelectedNodeId, setSelectedEdgeId, setMenuOpen, setConnectionDraft, setDirectorDesk, setBanner]);

  function closeDirectorDesk() {
    setDirectorDesk(null);
    setBanner("已返回画布。");
  }

  async function receiveDirectorDeskCaptures(nodeId: WorkflowNodeId, captures: DirectorDeskCapture[]) {
    if (!captures.length) return;
    const persistedCaptures = await Promise.all(captures.map(async (capture) => {
      try {
        const dataUrl = await uploadDirectorDeskData(capture.dataUrl, "image/png", "director-capture", workflowRef.current.projectId);
        return { ...capture, dataUrl };
      } catch {
        return capture;
      }
    }));
    const captureAssets = persistedCaptures.map((capture) => capture.dataUrl);
    const captureFiles = persistedCaptures.map((capture) => capture.fileName);
    setWorkflow((current) => {
      const downstream = new Set(getMutableDownstreamVideoNodeIds(current, nodeId));
      const directorTitle = getNodeTitle(current, nodeId);
      return {
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => {
          if (node.id === nodeId) return {
            ...node,
            status: "success",
            metrics: [{ label: "参考帧", value: String(persistedCaptures.length) }, { label: "工程", value: "已连接" }],
            preview: { ...node.preview, assets: captureAssets, caption: `${persistedCaptures.length} 张 3D 参考帧` },
            config: { ...node.config, captureCount: persistedCaptures.length, lastCaptureFile: captureFiles[0] ?? "director-desk-capture.png", referenceFrames: captureFiles, outputTarget: getDirectorOutputTargetTitle(current, nodeId) },
          };
          if (!downstream.has(node.id)) return node;
          return {
            ...node,
            status: node.status === "generating" ? node.status : "active",
            metrics: [{ label: "3D参考", value: String(persistedCaptures.length) }, ...node.metrics.filter((metric) => metric.label !== "3D参考").slice(0, 1)],
            preview: { ...node.preview, assets: captureAssets, caption: `${persistedCaptures.length} 张 3D 参考帧已接入` },
            config: { ...node.config, directorReferenceCount: persistedCaptures.length, directorReferenceFrames: captureFiles, directorReferenceSource: directorTitle },
          };
        }),
      };
    });
    setBanner(`已从 3D-BOX 接收 ${persistedCaptures.length} 张参考图，并同步到下游视频节点。`);
  }

  function receiveDirectorDeskProject(nodeId: WorkflowNodeId, project: DirectorProjectSnapshot) {
    setWorkflow((current) => {
      const node = getWorkflowNode(current, nodeId);
      if (!node || node.kind !== "director" || sameDirectorProjectSnapshot(node.directorProject, project)) return current;
      return { ...current, updatedAt: new Date().toISOString(), nodes: current.nodes.map((item) => item.id === nodeId ? { ...item, directorProject: project } : item) };
    });
  }

  async function receiveDirectorDeskReferenceVideo(nodeId: WorkflowNodeId, video: DirectorDeskReferenceVideo): Promise<DirectorDeskExportReceipt> {
    const key = `${nodeId}:${video.exportId}`;
    const existing = exportPromises.get(key);
    if (existing) return existing;
    const operation = (async () => {
      const alreadySaved = workflowRef.current.nodes.some((node) => node.directorExport?.sourceDirectorNodeId === nodeId && node.directorExport.exportId === video.exportId);
      if (alreadySaved) return { exportId: video.exportId, ok: true, message: "该导出结果已在画布中保留。" };
      try {
        const storageUri = await uploadDirectorDeskData(await readBlobAsDataUrl(video.blob), video.mimeType, "director-video", workflowRef.current.projectId);
        const result = appendDirectorVideoExport(workflowRef.current, nodeId, { exportId: video.exportId, storageUri, fileName: video.fileName, mimeType: video.mimeType, durationMs: video.durationMs, fps: video.fps, width: video.width, height: video.height, cameraPath: video.cameraPath });
        if (!result.nodeId) throw new Error("当前 3D-BOX 节点不存在，未创建视频结果。");
        const exportedNodeId = result.nodeId;
        // Previz → prompt mapping: carry the 3D-BOX scene layout onto the
        // returned video node so downstream generation keeps subject context.
        const previzPrompt = withDirectorPromptPrefix(undefined, getWorkflowNode(workflowRef.current, nodeId)?.directorProject);
        const finalWorkflow = previzPrompt
          ? {
              ...result.workflow,
              nodes: result.workflow.nodes.map((node) => (
                node.id === exportedNodeId && node.content?.kind === "video"
                  ? { ...node, content: { ...node.content, prompt: previzPrompt } }
                  : node
              )),
            }
          : result.workflow;
        workflowRef.current = finalWorkflow;
        setWorkflow(finalWorkflow);
        const message = result.appended ? `已保存 ${Math.round(video.durationMs / 100) / 10}s 3D-BOX 运镜视频，并新增独立结果节点。` : "该导出结果已在画布中保留。";
        setBanner(message);
        return { exportId: video.exportId, ok: true, message };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "视频上传失败";
        setBanner(`3D-BOX 导出未保存：${reason}`);
        return { exportId: video.exportId, ok: false, message: `${reason}，未创建视频结果。` };
      }
    })();
    exportPromises.set(key, operation);
    try { return await operation; } finally { exportPromises.delete(key); }
  }

  return { openDirectorDesk, closeDirectorDesk, receiveDirectorDeskCaptures, receiveDirectorDeskProject, receiveDirectorDeskReferenceVideo };
}

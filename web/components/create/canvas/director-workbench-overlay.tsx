"use client";

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { nanoid } from "nanoid";

import { CanvasDirectorWorkbench } from "@/components/canvas/director/canvas-director-workbench";
import { listDirectorModelAssets, uploadDirectorModelAsset } from "@/lib/zhiying/director/director-model-assets";
import { createDirectorScene } from "@/lib/zhiying/director/director-scene";
import { mergeDirectorOutputPreview } from "@/lib/zhiying/director/director-session";
import { directorUserScope, type DirectorModelAsset } from "@/lib/zhiying/director/host-ports";
import type { DirectorScene, DirectorSceneOutput } from "@/lib/zhiying/director/types";
import { getWorkflowNode, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { upsertDirectorPromptNode, upsertDirectorRenderNode, type DirectorRenderType } from "@/lib/zhiying/workflow-director-render-nodes";
import { getDirectorWorkbenchImageNodes, readBlobAsDataUrl, uploadDirectorDeskData } from "./director-desk-utils";
import type { DirectorDeskCapture, DirectorDeskExportReceipt, DirectorDeskReferenceVideo } from "./canvas-types";

/**
 * 原生 3D 预演台的全屏 overlay 宿主。整个模块在 React.lazy 边界内加载，
 * 因此本文件可以自由静态引用 three/R3F 侧模块而不污染主画布 chunk。
 *
 * 持久化：场景写回 node.directorScene（DirectorSceneBinding），写入必须走
 * setWorkflowSynced——协作激活时 diff→ops 通道广播落库，协作关闭时退化为
 * 普通 setState 并由 debounced PUT 兜底；直接写裸 setWorkflow 会在 collab
 * 激活时被 PUT 旁路静默丢弃——onFlush 无需另开存储通道。
 */
export function DirectorWorkbenchOverlay({
  workflow,
  nodeId,
  onClose,
  onDeleteImageNode,
  onReceiveCaptures,
  onReceiveReferenceVideo,
  setBanner,
  setWorkflowSynced,
}: {
  workflow: WorkflowDocument;
  nodeId: WorkflowNodeId;
  onClose: () => void;
  onDeleteImageNode: (nodeId: WorkflowNodeId) => void;
  onReceiveCaptures: (nodeId: WorkflowNodeId, captures: DirectorDeskCapture[]) => Promise<void>;
  onReceiveReferenceVideo: (nodeId: WorkflowNodeId, video: DirectorDeskReferenceVideo) => Promise<DirectorDeskExportReceipt>;
  setBanner: (value: string) => void;
  setWorkflowSynced: Dispatch<SetStateAction<WorkflowDocument>>;
}) {
  const node = getWorkflowNode(workflow, nodeId);
  const scene = node?.kind === "director" ? node.directorScene?.scene ?? null : null;
  const [modelAssets, setModelAssets] = useState<DirectorModelAsset[]>([]);

  // 节点被协作端删除/回收时，overlay 没有存在的意义，直接回画布。
  useEffect(() => {
    if (!node) onClose();
  }, [node, onClose]);

  // 场景写入是唯一出口：binding 的 shotId 跟随上一个仍存在的指针，
  // 否则回落到 activeShotId，保证卡片缩略图始终指向真镜头。
  const persistScene = useCallback((next: DirectorScene, shotIdOverride?: string) => {
    setWorkflowSynced((current) => {
      const target = getWorkflowNode(current, nodeId);
      if (!target || target.kind !== "director") return current;
      const previousShotId = target.directorScene?.shotId;
      const shotId = shotIdOverride && next.shots.some((shot) => shot.id === shotIdOverride)
        ? shotIdOverride
        : previousShotId && next.shots.some((shot) => shot.id === previousShotId)
          ? previousShotId
          : next.activeShotId;
      const directorScene = { directorSceneId: next.id, shotId, scene: next };
      return {
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((item) => item.id === nodeId ? { ...item, directorScene } : item),
      };
    });
  }, [nodeId, setWorkflowSynced]);

  // 首次打开（节点尚无 binding）：现场景种入 workflow，再回到正常持久化路径。
  useEffect(() => {
    if (node && node.kind === "director" && !node.directorScene) {
      persistScene(createDirectorScene(node.title));
    }
  }, [node, persistScene]);

  useEffect(() => {
    let cancelled = false;
    listDirectorModelAssets(workflow.projectId)
      .then((assets) => { if (!cancelled) setModelAssets(assets); })
      .catch(() => { if (!cancelled) setModelAssets([]); });
    return () => { cancelled = true; };
  }, [workflow.projectId]);

  const handleUploadModel = useCallback(async (file: File) => {
    const asset = await uploadDirectorModelAsset(workflow.projectId, file);
    setModelAssets((current) => [...current.filter((item) => item.id !== asset.id), asset]);
    return asset;
  }, [workflow.projectId]);

  // 全景图走通用 base64 上传通道（与渲染 capture 同 kind 语义分离便于审计）。
  const handleUploadImage = useCallback(async (blob: Blob, _fileName: string) => {
    const dataUrl = await readBlobAsDataUrl(blob);
    return uploadDirectorDeskData(dataUrl, blob.type || "image/jpeg", "director-panorama", workflow.projectId);
  }, [workflow.projectId]);

  const handleApply = useCallback(async (output: DirectorSceneOutput) => {
    const shotName = output.shot.name || "导演台镜头";
    const fileName = `${shotName}.png`;
    const exportedAt = new Date().toISOString();

    // 各渲染通道只落一次存储：captures 通道与物化节点共用同一 URI，不重复上传。
    // 上传失败回落 dataUrl（与 captures 既有 fallback 语义一致），apply 不因此失败。
    const uploadRender = async (blob: Blob) => {
      const dataUrl = await readBlobAsDataUrl(blob);
      try {
        return await uploadDirectorDeskData(dataUrl, blob.type || "image/png", "director-capture", workflow.projectId);
      } catch {
        return dataUrl;
      }
    };
    const beautyUri = await uploadRender(output.beauty);
    const depthUri = output.depth ? await uploadRender(output.depth) : undefined;
    const normalUri = output.normal ? await uploadRender(output.normal) : undefined;

    await onReceiveCaptures(nodeId, [{ dataUrl: beautyUri, fileName }]);

    if (output.clayVideo) {
      // 导出与 beauty 共用同一渲染目标，用 beauty 的真实宽高如实落 schema。
      const bitmap = await createImageBitmap(output.beauty);
      const camera = output.scene.cameras.find((item) => item.id === output.shot.cameraId);
      const cameraPath = (camera?.keyframes ?? [])
        .toSorted((a, b) => a.time - b.time)
        .map((keyframe) => ({ fov: camera?.fov ?? 50, position: [...keyframe.transform.position], target: [...(camera?.target ?? [0, 1, 0])] }));
      await onReceiveReferenceVideo(nodeId, {
        exportId: nanoid(),
        blob: output.clayVideo,
        fileName: `${output.shot.name || "运镜"}.webm`,
        mimeType: output.clayVideoMimeType || output.clayVideo.type || "video/webm",
        durationMs: Math.round(output.shot.duration * 1000),
        fps: output.shot.fps,
        width: bitmap.width,
        height: bitmap.height,
        cameraPath,
      });
      bitmap.close();
    }

    // 物化渲染节点 + shot 指针合并统一在一次函数式更新内：作用于最新快照，
    // 绝不回滚 apply 期间的并发场景编辑；beauty/depth/normal 各自独立寻址。
    const renders: Array<{ renderType: DirectorRenderType; storageUri: string; fileName: string }> = [
      { renderType: "preview", storageUri: beautyUri, fileName },
      ...(depthUri ? [{ renderType: "depth" as const, storageUri: depthUri, fileName: `${shotName}-depth.png` }] : []),
      ...(normalUri ? [{ renderType: "normal" as const, storageUri: normalUri, fileName: `${shotName}-normal.png` }] : []),
    ];
    setWorkflowSynced((current) => {
      const target = getWorkflowNode(current, nodeId);
      const latest = target?.directorScene?.scene;
      if (!target || target.kind !== "director" || !latest) return current;

      let next = current;
      const pointers: Partial<Record<DirectorRenderType, string>> = {};
      for (const render of renders) {
        const result = upsertDirectorRenderNode(next, nodeId, {
          shotId: output.shot.id,
          shotName,
          renderType: render.renderType,
          storageUri: render.storageUri,
          fileName: render.fileName,
          exportedAt,
        });
        next = result.workflow;
        if (result.nodeId) pointers[render.renderType] = result.nodeId;
      }
      // G10：镜头提示词同步落为文本节点（同镜头原位更新），可直接连到下游生成节点复用。
      next = upsertDirectorPromptNode(next, nodeId, { shotId: output.shot.id, shotName, prompt: output.prompt }).workflow;

      const merged = mergeDirectorOutputPreview(latest, {
        sceneId: output.scene.id,
        shotId: output.shot.id,
        previewNodeId: pointers.preview,
        depthNodeId: pointers.depth,
        normalNodeId: pointers.normal,
      });
      if (!merged) return next;
      const directorScene = { directorSceneId: merged.id, shotId: output.shot.id, scene: merged };
      return {
        ...next,
        updatedAt: new Date().toISOString(),
        nodes: next.nodes.map((item) => item.id === nodeId
          ? { ...item, directorScene, config: { ...item.config, ...(pointers.preview ? { directorPreviewNodeId: pointers.preview } : {}) } }
          : item),
      };
    });
    setBanner(`已把「${shotName}」渲染输出与镜头提示词写回画布，并同步到下游视频节点。`);
  }, [nodeId, workflow.projectId, onReceiveCaptures, onReceiveReferenceVideo, setBanner, setWorkflowSynced]);

  if (!scene) {
    return (
      <div className="fixed inset-0 z-[90] grid place-items-center bg-surface-app" role="status">
        <p className="text-sm text-ink-muted">正在准备 3D 场景…</p>
      </div>
    );
  }

  return (
    <CanvasDirectorWorkbench
      open
      scene={scene}
      imageNodes={getDirectorWorkbenchImageNodes(workflow, nodeId)}
      modelAssets={modelAssets}
      onboardingScope={directorUserScope()}
      onClose={onClose}
      onChange={persistScene}
      onApply={handleApply}
      onDeleteImageNode={(id) => onDeleteImageNode(id as WorkflowNodeId)}
      onUploadModel={handleUploadModel}
      onUploadImage={handleUploadImage}
    />
  );
}

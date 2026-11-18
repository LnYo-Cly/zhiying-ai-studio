"use client";

import { useEffect } from "react";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { attachComposerEditIntentListener, attachImageEditListeners, attachSetPrimaryListener } from "./canvas-node-media-actions";
import { applyNodeMediaHistoryItem } from "./canvas-node-media-history";
import { attachImageAssetDeleteListener } from "./canvas-image-asset-actions";
import { attachVideoFrameExtractListener } from "./canvas-video-frame-extract";
import { attachVideoExtractAudioListener } from "./canvas-video-extract-audio";
import { attachVideoToTimelineListener } from "./canvas-video-to-timeline";
import { attachNodeReshootListener } from "./canvas-node-reshoot";
import { attachVideoContinueListener } from "./canvas-video-continue";
import { attachVideoTitleCardListener } from "./canvas-video-title-card";
import { attachCharacterMultiviewListener } from "./canvas-character-multiview";
import { attachQuickAssetListener, attachSaveReferenceListener } from "./canvas-quick-asset";
import { attachScriptSpawnListener } from "./canvas-script-spawn";
import { attachShotNodeBatchListener } from "./canvas-shot-node-batch";
import { attachCapturePromoteListener } from "./canvas-capture-promote";
import { attachVideoFinalCutListener } from "./canvas-video-final-cut";
import { attachClipRegenerateListener } from "@/components/canvas/script/smart-clip/clip-regenerate";
import { attachNodeRefineListener } from "./canvas-node-refine";
import { attachDisplayNodeContentListener } from "@/lib/zhiying/display-nodes";
import { attachNodeDataPatchListener } from "@/lib/zhiying/canvas-node-data";
import { attachScriptBoardListener } from "@/lib/zhiying/script-storyboard";
import { attachScriptCastEnrichListener } from "./canvas-script-cast";
import { attachDrawingSaveListener } from "@/lib/zhiying/drawing-node";
import { attachConfigSubmissionListener } from "@/lib/zhiying/skill-config-nodes";
import { attachBatchTableIntentListener } from "./canvas-batch-table-actions";
import { attachMediaConversionListener } from "./canvas-media-conversion-actions";
import { persistCanvasMediaFile } from "@/lib/zhiying/canvas-media-persist";
import type { WorkflowNode } from "@/lib/zhiying/workflow-types";

/** 画布窗口事件监听挂载（从 use-canvas-node-actions 迁出控规模；纯迁出零行为变化）。 */
export function useCanvasEventListeners({ workflow, getNode, pushCanvasSnapshot, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner, applyComposerSubmission }: {
  workflow: WorkflowDocument;
  getNode: (workflow: WorkflowDocument, nodeId: WorkflowNodeId) => WorkflowNode | undefined;
  pushCanvasSnapshot: (label?: string) => void;
  setWorkflow: import("react").Dispatch<import("react").SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: import("react").Dispatch<import("react").SetStateAction<WorkflowNodeId | null>>;
  setSelectedEdgeId: (value: null) => void;
  setComposerNodeId: import("react").Dispatch<import("react").SetStateAction<WorkflowNodeId | null>>;
  setBanner: (message: string) => void;
  applyComposerSubmission: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string, options?: { draft?: Omit<ComposerDraft, "clientRequestId">; deriveToNewNode?: boolean }) => void;
}) {
  useEffect(() => attachComposerEditIntentListener({
    workflow, getNode, pushCanvasSnapshot, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner,
  }), [getNode, pushCanvasSnapshot, setBanner, setComposerNodeId, setSelectedEdgeId, setSelectedNodeId, setWorkflow, workflow]);
  useEffect(() => attachImageEditListeners({ workflow, projectId: workflow.projectId, setBanner, setWorkflow, applyComposerSubmission }), [setBanner, workflow]);
  useEffect(() => attachVideoFrameExtractListener({ workflow, setWorkflow, setSelectedNodeId, setBanner, projectId: workflow.projectId }), [workflow, setWorkflow, setSelectedNodeId, setBanner]);
  useEffect(() => attachVideoExtractAudioListener({ workflow, setWorkflow, setBanner }), [workflow, setWorkflow, setBanner]);
  useEffect(() => attachVideoToTimelineListener({ workflow, setWorkflow, setBanner }), [workflow, setWorkflow, setBanner]);
  useEffect(() => attachNodeReshootListener({ workflow, setBanner, applyComposerSubmission }), [workflow, setBanner, applyComposerSubmission]);
  useEffect(() => attachVideoContinueListener({ workflow, setWorkflow, setSelectedNodeId, setBanner, applyComposerSubmission }), [workflow, setWorkflow, setSelectedNodeId, setBanner, applyComposerSubmission]);
  useEffect(() => attachVideoTitleCardListener({ workflow, setWorkflow, setSelectedNodeId, setBanner }), [workflow, setWorkflow, setSelectedNodeId, setBanner]);
  useEffect(() => attachCharacterMultiviewListener({ workflow, setWorkflow, setSelectedNodeId, setBanner, applyComposerSubmission }), [workflow, setWorkflow, setSelectedNodeId, setBanner, applyComposerSubmission]);
  useEffect(() => attachSetPrimaryListener({ setWorkflow }), [setWorkflow]);
  // K4 节点级媒体版本历史「设为当前」：弹窗派发 → 这里复用 patchNodeMedia 写回 + 撤销快照。
  useEffect(() => applyNodeMediaHistoryItem({ setWorkflow, pushCanvasSnapshot, setBanner }), [pushCanvasSnapshot, setBanner, setWorkflow]);
  useEffect(() => attachImageAssetDeleteListener({ setWorkflow }), [setWorkflow]);
  useEffect(() => {
    const offSpawn = attachScriptSpawnListener({ workflow, setWorkflow, setSelectedNodeId, setBanner, applyComposerSubmission });
    const offBatch = attachShotNodeBatchListener({ workflow, setWorkflow, setBanner });
    const offSave = attachSaveReferenceListener({ workflow, setWorkflow, setBanner });
    return () => { offSpawn(); offBatch(); offSave(); };
  }, [setBanner, workflow]);
  useEffect(() => attachQuickAssetListener({ workflow, setWorkflow, setBanner, applyComposerSubmission }), [setBanner, workflow]);
  useEffect(() => attachCapturePromoteListener({ workflow, setWorkflow, setBanner }), [setBanner, workflow]);
  useEffect(() => attachClipRegenerateListener({ workflow, setWorkflow, setBanner, applyComposerSubmission }), [workflow, setWorkflow, setBanner, applyComposerSubmission]);
  useEffect(() => attachVideoFinalCutListener({ workflow, setBanner, applyComposerSubmission }), [workflow, setBanner, applyComposerSubmission]);
  useEffect(() => attachNodeRefineListener({ workflow, setWorkflow, setSelectedNodeId, setBanner }), [workflow, setWorkflow, setSelectedNodeId, setBanner]);
  // 展示类（markdown/svg/html/chart）与绘图（drawing）的写回通道：批次只负责派发，
  // 监听必须挂在这里，否则卡内「保存」有出无回、刷新即丢。
  useEffect(() => attachDisplayNodeContentListener({ setWorkflow, pushCanvasSnapshot, setBanner }), [pushCanvasSnapshot, setBanner, setWorkflow]);
  // Y11a K5/K9：文本字号与背板颜色共用 content.data 写回通道（可撤销、协作同步）；锁定节点拒绝写回。
  useEffect(() => attachNodeDataPatchListener({ setWorkflow, pushCanvasSnapshot, getWorkflow: () => workflow }), [pushCanvasSnapshot, setWorkflow, workflow]);
  // script 卡上编辑器写回：整块 V2 content（可撤销）。
  useEffect(() => attachScriptBoardListener({ setWorkflow, pushCanvasSnapshot }), [pushCanvasSnapshot, setWorkflow]);
  // script 卡上生成 Cast 自动化：确认落表后补 characterRefs（独立快照）。
  useEffect(() => attachScriptCastEnrichListener({ workflow, setWorkflow, pushCanvasSnapshot, setBanner }), [pushCanvasSnapshot, setBanner, setWorkflow, workflow]);
  useEffect(() => attachDrawingSaveListener({
    setWorkflow,
    pushCanvasSnapshot,
    setBanner,
    projectId: workflow.projectId,
    persistImage: workflow.projectId
      ? async (blob) => (await persistCanvasMediaFile(workflow.projectId!, new File([blob], "drawing.png", { type: "image/png" }), "image")).url
      : undefined,
  }), [pushCanvasSnapshot, setBanner, setWorkflow, workflow.projectId]);
  // 节点写回缺口收口：batch-table 提交通道、config 提交回写、media-conversion
  // 输入物化与产物持久化。批次叶子只负责派发，监听统一挂在这一个挂载点。
  useEffect(() => attachBatchTableIntentListener({
    workflow, setWorkflow, setBanner, applyComposerSubmission, pushCanvasSnapshot,
  }), [workflow, setWorkflow, setBanner, applyComposerSubmission, pushCanvasSnapshot]);
  useEffect(() => attachConfigSubmissionListener({ workflow, setWorkflow }), [workflow, setWorkflow]);
  useEffect(() => attachMediaConversionListener({ workflow, setWorkflow, setBanner }), [workflow, setWorkflow, setBanner]);
}

"use client";

import type { ComposerDraft, ComposerSubmission, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { WorkflowNode, WorkflowNodeId, WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { NodeLocalComposer } from "@/components/canvas/node-local-composer";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";
import { COMPOSER_SCREEN_HEIGHT, TASK_COMPOSER_SCREEN_HEIGHT, composerAnchorPoint } from "@/components/canvas/composer-geometry";
import type { NodeTaskSubmitFn } from "@/components/canvas/use-node-task";
import { NodeTaskComposer } from "./node-task-composer";

type ComposerAnchorBase = {
  node: WorkflowNode;
  references: ComposerReferenceCard[];
  pickableNodes: WorkflowNode[];
  assetLibrary?: AssetLibrary | null;
  screenWidth: number;
  canvasZoom: number;
  /** 世界平移（屏幕空间钳位用）。 */
  canvasPan: WorkflowPoint;
  /** 视口屏幕尺寸；未测量（0×0）退化为节点正下方无钳位。 */
  viewportSize: { width: number; height: number };
  onClose: () => void;
  onPromptCommit: (prompt: string) => void;
  onRemoveReference: (edgeId: string) => void;
  onAddReferenceFromNode: (sourceNodeId: WorkflowNodeId) => void;
  onAddReferenceFromAsset?: (item: { assetId: string; label: string; previewUrl?: string }) => void;
  /** I 引用语法：点引用卡/行内 token → 高亮对应上游节点与边。 */
  onTokenFocus?: (token: { nodeId?: string; edgeId?: string }) => void;
};

/** 浮出面板定位：锚点 = 屏幕空间钳位后的面板中心点（世界坐标），面板以
 *  translateX(-50%) scale(--canvas-inv-zoom) + transformOrigin:center top 反向缩放——
 *  任意缩放级中心恒对齐、控件尺寸恒为屏幕像素；live 缩放帧经 CSS 变量逐帧生效。 */
function composerPanelStyle(): React.CSSProperties {
  return { position: "absolute", left: 0, top: 0, transform: "translateX(-50%) scale(var(--canvas-inv-zoom, 1))", transformOrigin: "center top", pointerEvents: "auto" };
}

function ComposerAnchorFrame({ node, canvasPan, canvasZoom, viewportSize, screenWidth, panelScreenHeight, children }: ComposerAnchorBase & { panelScreenHeight: number; children: React.ReactNode }) {
  const anchor = composerAnchorPoint({
    nodeBox: node.box,
    pan: canvasPan,
    zoom: canvasZoom,
    viewportWidth: viewportSize.width,
    viewportHeight: viewportSize.height,
    panelScreenWidth: screenWidth,
    panelScreenHeight,
  });
  return (
    <div
      style={{ position: "absolute", left: anchor.x, top: anchor.y, width: 0, height: 0, pointerEvents: "none" }}
      data-composer-anchor
      data-anchor-node-id={node.id}
      data-anchor-placement={anchor.placement}
    >
      {children}
    </div>
  );
}

export function ComposerAnchor({
  node,
  projectId,
  references,
  pickableNodes,
  assetLibrary,
  screenWidth,
  canvasZoom,
  canvasPan,
  viewportSize,
  models,
  currentModel,
  onClose,
  onOpenTextEditor,
  onExpandTextEditor,
  onPromptCommit,
  onSwitchModel,
  onRemoveReference,
  onAddReferenceFromNode,
  onAddReferenceFromAsset,
  onTokenFocus,
  onReferencePickModeChange,
  onSubmissionChange,
}: ComposerAnchorBase & {
  projectId?: string;
  models: ModelCatalogItem[];
  currentModel: string;
  onOpenTextEditor: () => void;
  onExpandTextEditor: () => void;
  onSwitchModel: (modelId: string) => void | Promise<void>;
  onReferencePickModeChange: (active: boolean) => void;
  onSubmissionChange: (submission: ComposerSubmission, prompt: string, draft: Omit<ComposerDraft, "clientRequestId">, options?: { deriveToNewNode?: boolean }) => void;
}) {
  return (
    <ComposerAnchorFrame
      node={node} references={references} pickableNodes={pickableNodes} assetLibrary={assetLibrary}
      screenWidth={screenWidth} canvasZoom={canvasZoom} canvasPan={canvasPan} viewportSize={viewportSize}
      panelScreenHeight={COMPOSER_SCREEN_HEIGHT}
      onClose={onClose} onPromptCommit={onPromptCommit} onRemoveReference={onRemoveReference}
      onAddReferenceFromNode={onAddReferenceFromNode} onAddReferenceFromAsset={onAddReferenceFromAsset}
    >
      <NodeLocalComposer
        node={node}
        projectId={projectId}
        references={references}
        pickableNodes={pickableNodes}
        assetLibrary={assetLibrary}
        onRemoveReference={onRemoveReference}
        onAddReferenceFromNode={onAddReferenceFromNode}
        onAddReferenceFromAsset={onAddReferenceFromAsset}
        onReferencePickModeChange={onReferencePickModeChange}
        models={models}
        currentModel={currentModel}
        screenWidth={screenWidth}
        style={composerPanelStyle()}
        onClose={onClose}
        onOpenTextEditor={onOpenTextEditor}
        onExpandTextEditor={onExpandTextEditor}
        onPromptCommit={onPromptCommit}
        onSwitchModel={onSwitchModel}
        onSubmissionChange={onSubmissionChange}
        onTokenFocus={onTokenFocus}
      />
    </ComposerAnchorFrame>
  );
}

/** 业务任务条锚点（smart-clip / director）：指令进节点业务 execution，不走全局 Agent 预填。 */
export function TaskComposerAnchor({
  node,
  projectId,
  references,
  pickableNodes,
  assetLibrary,
  screenWidth,
  canvasZoom,
  canvasPan,
  viewportSize,
  onClose,
  onPromptCommit,
  onSubmitTask,
  onOpenDirector,
  onRemoveReference,
  onAddReferenceFromNode,
  onAddReferenceFromAsset,
  onTokenFocus,
}: ComposerAnchorBase & {
  projectId?: string;
  onSubmitTask: NodeTaskSubmitFn;
  onOpenDirector: (nodeId: WorkflowNodeId) => void;
}) {
  return (
    <ComposerAnchorFrame
      node={node} references={references} pickableNodes={pickableNodes} assetLibrary={assetLibrary}
      screenWidth={screenWidth} canvasZoom={canvasZoom} canvasPan={canvasPan} viewportSize={viewportSize}
      panelScreenHeight={TASK_COMPOSER_SCREEN_HEIGHT}
      onClose={onClose} onPromptCommit={onPromptCommit} onRemoveReference={onRemoveReference}
      onAddReferenceFromNode={onAddReferenceFromNode} onAddReferenceFromAsset={onAddReferenceFromAsset}
    >
      <NodeTaskComposer
        node={node}
        references={references}
        pickableNodes={pickableNodes}
        assetLibrary={assetLibrary}
        projectId={projectId}
        screenWidth={screenWidth}
        style={composerPanelStyle()}
        onClose={onClose}
        onPromptCommit={onPromptCommit}
        onSubmitTask={onSubmitTask}
        onOpenDirector={onOpenDirector}
        onRemoveReference={onRemoveReference}
        onAddReferenceFromNode={onAddReferenceFromNode}
        onAddReferenceFromAsset={onAddReferenceFromAsset}
        onTokenFocus={onTokenFocus}
      />
    </ComposerAnchorFrame>
  );
}

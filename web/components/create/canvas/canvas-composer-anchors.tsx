"use client";

import type { ComposerDraft, ComposerSubmission, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { NodeContent, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { NodeLocalComposer } from "@/components/canvas/node-local-composer";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";
import { NodeInstructionComposer } from "./node-instruction-composer";

type ComposerAnchorBase = {
  node: WorkflowNode;
  references: ComposerReferenceCard[];
  pickableNodes: WorkflowNode[];
  assetLibrary?: AssetLibrary | null;
  screenWidth: number;
  canvasZoom: number;
  onClose: () => void;
  onPromptCommit: (prompt: string) => void;
  onRemoveReference: (edgeId: string) => void;
  onAddReferenceFromNode: (sourceNodeId: WorkflowNodeId) => void;
  onAddReferenceFromAsset?: (item: { assetId: string; label: string; previewUrl?: string }) => void;
};

/** 浮出面板定位：锚点落在节点正下沿中心，面板以 translateX(-50%) scale(1/zoom)
 *  + transformOrigin:center top 反向缩放——任意缩放级中心恒对齐（与
 *  MediaNodeContentToolbar 同款数学；旧 left=-(W/2)/zoom 只在 zoom=1 居中）。 */
function composerPanelStyle(canvasZoom: number): React.CSSProperties {
  const safeZoom = Math.max(canvasZoom, 0.1);
  return { position: "absolute", left: 0, top: 0, transform: `translateX(-50%) scale(${1 / safeZoom})`, transformOrigin: "center top", pointerEvents: "auto" };
}

export function ComposerAnchor({
  node,
  projectId,
  references,
  pickableNodes,
  assetLibrary,
  screenWidth,
  canvasZoom,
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
    <div
      style={{ position: "absolute", left: node.box.x + node.box.width / 2, top: node.box.y + node.box.height + 8, width: 0, height: 0, pointerEvents: "none" }}
      data-composer-anchor
      data-anchor-node-id={node.id}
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
        style={composerPanelStyle(canvasZoom)}
        onClose={onClose}
        onOpenTextEditor={onOpenTextEditor}
        onExpandTextEditor={onExpandTextEditor}
        onPromptCommit={onPromptCommit}
        onSwitchModel={onSwitchModel}
        onSubmissionChange={onSubmissionChange}
      />
    </div>
  );
}

export function InstructionComposerAnchor({
  node,
  references,
  pickableNodes,
  assetLibrary,
  screenWidth,
  canvasZoom,
  onClose,
  onPromptCommit,
  onSubmitInstruction,
  onOpenDirector,
  onRemoveReference,
  onAddReferenceFromNode,
  onAddReferenceFromAsset,
  onNodeContentChange,
}: ComposerAnchorBase & {
  onSubmitInstruction: (nodeId: WorkflowNodeId, prompt: string) => void;
  onOpenDirector: (nodeId: WorkflowNodeId) => void;
  onNodeContentChange: (nodeId: WorkflowNodeId, content: NodeContent) => void;
}) {
  return (
    <div
      style={{ position: "absolute", left: node.box.x + node.box.width / 2, top: node.box.y + node.box.height + 8, width: 0, height: 0, pointerEvents: "none" }}
      data-composer-anchor
      data-anchor-node-id={node.id}
    >
      <NodeInstructionComposer
        node={node}
        references={references}
        pickableNodes={pickableNodes}
        assetLibrary={assetLibrary}
        screenWidth={screenWidth}
        style={composerPanelStyle(canvasZoom)}
        onClose={onClose}
        onPromptCommit={onPromptCommit}
        onSubmitInstruction={onSubmitInstruction}
        onOpenDirector={onOpenDirector}
        onRemoveReference={onRemoveReference}
        onAddReferenceFromNode={onAddReferenceFromNode}
        onAddReferenceFromAsset={onAddReferenceFromAsset}
        onContentChange={onNodeContentChange}
      />
    </div>
  );
}

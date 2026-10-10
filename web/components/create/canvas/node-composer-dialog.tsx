"use client";

import type { ComposerDraft, ComposerSubmission, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { NodeLocalComposer } from "@/components/canvas/node-local-composer";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";

/** 节点 composer dialog（对齐影策点击弹窗）：壳是居中 modal，内容直接复用
 *  NodeLocalComposer（引用/模型/提交全套行为不变）。批 1 只接文本节点。 */
export function NodeComposerDialog({
  node,
  projectId,
  references,
  pickableNodes,
  assetLibrary,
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
}: {
  node: WorkflowNode;
  projectId?: string;
  references: ComposerReferenceCard[];
  pickableNodes: WorkflowNode[];
  assetLibrary?: AssetLibrary | null;
  models: ModelCatalogItem[];
  currentModel: string;
  onClose: () => void;
  onOpenTextEditor: () => void;
  onExpandTextEditor: () => void;
  onPromptCommit: (prompt: string) => void;
  onSwitchModel: (modelId: string) => void | Promise<void>;
  onRemoveReference: (edgeId: string) => void;
  onAddReferenceFromNode: (sourceNodeId: WorkflowNodeId) => void;
  onAddReferenceFromAsset?: (item: { assetId: string; label: string; previewUrl?: string }) => void;
  onTokenFocus?: (token: { nodeId?: string; edgeId?: string }) => void;
  onReferencePickModeChange: (active: boolean) => void;
  onSubmissionChange: (submission: ComposerSubmission, prompt: string, draft: Omit<ComposerDraft, "clientRequestId">, options?: { deriveToNewNode?: boolean }) => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        aria-label={`${node.title} 提示词`}
        className="max-w-[700px] gap-0 p-4 sm:max-w-[700px]"
        data-node-composer-dialog
        data-node-id={node.id}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <DialogTitle className="sr-only">{node.title} 提示词</DialogTitle>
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
          screenWidth={660}
          onClose={onClose}
          onOpenTextEditor={onOpenTextEditor}
          onExpandTextEditor={onExpandTextEditor}
          onPromptCommit={onPromptCommit}
          onSwitchModel={onSwitchModel}
          onSubmissionChange={onSubmissionChange}
          onTokenFocus={onTokenFocus}
        />
      </DialogContent>
    </Dialog>
  );
}

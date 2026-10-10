"use client";

import type { ReactNode } from "react";
import type { ComposerDraft, ComposerSubmission, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { COMPOSER_SCREEN_WIDTH } from "@/components/canvas/composer-geometry";
import { NodeLocalComposer } from "@/components/canvas/node-local-composer";
import { NodeTaskComposer } from "./node-task-composer";
import type { NodeTaskSubmitFn } from "@/components/canvas/use-node-task";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";

/** 点击节点弹窗的共用壳（对齐影策点击弹窗）：只做居中定位，视觉容器由 composer
 *  自带的卡片承担——壳若再带 padding/背景/描边，就会在卡片外多套一层，并多出一个
 *  与 composer 头部重复的关闭键。
 *
 *  非 modal + 不响应外部点击关闭：画布是主操作面，点别的节点要能切换/继续操作，
 *  点空白由画布自身的清选择逻辑收起本面板；遮罩 pointer-events-none 放行指针。 */
function ComposerDialogShell({ node, onClose, children }: { node: WorkflowNode; onClose: () => void; children: ReactNode }) {
  return (
    <Dialog open modal={false} disablePointerDismissal onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        aria-label={`${node.title} 提示词`}
        className="max-w-[700px] gap-0 rounded-none bg-transparent p-0 ring-0 sm:max-w-[700px]"
        showCloseButton={false}
        overlayClassName="pointer-events-none"
        data-node-composer-dialog
        data-node-id={node.id}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <DialogTitle className="sr-only">{node.title} 提示词</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** 生成类节点（文本/图片/视频/音频）弹窗：内容为 NodeLocalComposer。 */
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
    <ComposerDialogShell node={node} onClose={onClose}>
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
        screenWidth={COMPOSER_SCREEN_WIDTH}
        onClose={onClose}
        onOpenTextEditor={onOpenTextEditor}
        onExpandTextEditor={onExpandTextEditor}
        onPromptCommit={onPromptCommit}
        onSwitchModel={onSwitchModel}
        onSubmissionChange={onSubmissionChange}
        onTokenFocus={onTokenFocus}
      />
    </ComposerDialogShell>
  );
}

/** 业务任务节点（剪辑/导演）弹窗：内容为 NodeTaskComposer。 */
export function NodeTaskComposerDialog({
  node,
  projectId,
  references,
  pickableNodes,
  assetLibrary,
  onClose,
  onPromptCommit,
  onSubmitTask,
  onOpenDirector,
  onRemoveReference,
  onAddReferenceFromNode,
  onAddReferenceFromAsset,
  onTokenFocus,
}: {
  node: WorkflowNode;
  projectId?: string;
  references: ComposerReferenceCard[];
  pickableNodes: WorkflowNode[];
  assetLibrary?: AssetLibrary | null;
  onClose: () => void;
  onPromptCommit: (prompt: string) => void;
  onSubmitTask: NodeTaskSubmitFn;
  onOpenDirector: (nodeId: WorkflowNodeId) => void;
  onRemoveReference: (edgeId: string) => void;
  onAddReferenceFromNode: (sourceNodeId: WorkflowNodeId) => void;
  onAddReferenceFromAsset?: (item: { assetId: string; label: string; previewUrl?: string }) => void;
  onTokenFocus?: (token: { nodeId?: string; edgeId?: string }) => void;
}) {
  return (
    <ComposerDialogShell node={node} onClose={onClose}>
      <NodeTaskComposer
        node={node}
        references={references}
        pickableNodes={pickableNodes}
        assetLibrary={assetLibrary}
        projectId={projectId}
        screenWidth={COMPOSER_SCREEN_WIDTH}
        onClose={onClose}
        onPromptCommit={onPromptCommit}
        onSubmitTask={onSubmitTask}
        onOpenDirector={onOpenDirector}
        onRemoveReference={onRemoveReference}
        onAddReferenceFromNode={onAddReferenceFromNode}
        onAddReferenceFromAsset={onAddReferenceFromAsset}
        onTokenFocus={onTokenFocus}
      />
    </ComposerDialogShell>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState, type PointerEvent } from "react";
import type { ComposerDraft, ComposerSubmission, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { getImageContentUrls } from "@/lib/zhiying/workflow-types";
import type {
  NodeGroup,
  RichTextDocument,
  TryActionKind,
  WorkflowEdge,
  WorkflowEdgeId,
  WorkflowNode,
  WorkflowNodeId,
  WorkflowNodeKind,
  WorkflowPoint,
  WorkflowPortSide,
} from "@/lib/zhiying/workflow-model";
import { isLocalComposerNode } from "@/components/canvas/node-local-composer";
import { isTaskComposerNode } from "@/components/canvas/node-task-composer-types";
import type { NodeTaskSubmitFn } from "@/components/canvas/use-node-task";
import { getIncomingComposerReferences } from "@/components/canvas/composer-reference-utils";
import { NodeQuickConnectPanel, type QuickConnectOption } from "@/components/canvas/node-quick-connect-panel";
import { useNodeVisualState } from "@/components/create/hooks/use-node-visual-state";
import { useNodeHeadbar } from "@/components/create/hooks/use-node-headbar";
import { ComposerAnchor, TaskComposerAnchor } from "./canvas-composer-anchors";
import { CanvasNodeHeadBar } from "./canvas-node-head-bar";
import { NodeComposerDialog } from "./node-composer-dialog";
import { GroupLayer, MultiSelectLayer } from "./multi-select-layer";
import { WorkflowEdgeLayer } from "./workflow-edge-layer";
import { WorkflowNodeCard } from "./workflow-node-card";
import { WorkflowNodeMenu } from "./workflow-node-menu";
import { buildPreviewCurve, getPortPoint } from "./canvas-utils";
import { emitReferencePickMode, refPickableState } from "./use-canvas-modes";
import type { ConnectionDraft, ConnectionPreview, QuickConnectRequest } from "./canvas-types";

export type CanvasStageNodeLayerProps = {
  stageNodes: WorkflowNode[];
  visibleNodes: WorkflowNode[];
  stageEdges: WorkflowEdge[];
  referenceEdges: WorkflowEdge[];
  nodeMap: Map<WorkflowNodeId, WorkflowNode>;
  groups: NodeGroup[];
  selectedEdgeId: WorkflowEdgeId | null;
  selectedNodeId: WorkflowNodeId | null;
  selectedNodeIds?: Set<WorkflowNodeId>;
  highlightedNodeIds: Set<WorkflowNodeId>;
  connectionDraft: ConnectionDraft | null;
  connectionPreview: ConnectionPreview | null;
  dragDraft: { nodeId: string | null } | null;
  multiDragDraft: { ids?: string[] } | null;
  selectedNode?: WorkflowNode;
  composerNodeId: WorkflowNodeId | null;
  editingTextNodeId: WorkflowNodeId | null;
  composerScreenWidth: number;
  canvasZoom: number;
  /** Composer 锚点屏幕空间钳位：世界平移 + 视口尺寸。 */
  canvasPan: WorkflowPoint;
  composerViewportSize: { width: number; height: number };
  projectId?: string;
  modelCatalog: ModelCatalogItem[];
  currentModel: string;
  referencePickActive: boolean;
  menuOpen: boolean;
  menuAnchorLabel: string | null;
  menuPosition: WorkflowPoint | null;
  quickConnect: QuickConnectRequest | null;
  quickConnectOptions: QuickConnectOption[];
  legalInputIds: Set<WorkflowNodeId>;
  legalOutputIds: Set<WorkflowNodeId>;
  multiSelectNodes: WorkflowNode[];
  runnableSelectionCount: number;
  multiSelectBusy: boolean;
  assetLibrary?: import("@/lib/zhiying/asset-model").AssetLibrary | null;
  onReferencePickModeChange: (active: boolean) => void;
  onSelectEdge: (edgeId: WorkflowEdgeId) => void;
  onSelectNode: (nodeId: WorkflowNodeId, additive?: boolean) => void;
  onFocusAgent: (nodeId: WorkflowNodeId) => void;
  onOpenDirector: (nodeId: WorkflowNodeId) => void;
  onDownloadText: (node: WorkflowNode) => void;
  onPortClick: (nodeId: WorkflowNodeId, side: WorkflowPortSide) => void;
  onPortPointerDown: (nodeId: WorkflowNodeId, side: WorkflowPortSide, event: React.PointerEvent<HTMLButtonElement>) => void;
  onDragStart: (nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLElement>) => void;
  onResizeStart: (nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLButtonElement>) => void;
  onTryAction: (action: TryActionKind, nodeId: WorkflowNodeId) => void;
  onMediaDimensions?: (nodeId: WorkflowNodeId, width: number, height: number) => void;
  onGroupFrameDragStart?: (nodeIds: WorkflowNodeId[], event: React.PointerEvent<HTMLElement>) => void;
  onGroupAction?: (groupId: string, action: "collapse" | "expand" | "dissolve" | "rename", title?: string) => void;
  onTitleRename: (nodeId: WorkflowNodeId, title: string) => void;
  onOpenTextEditor: (nodeId: WorkflowNodeId) => void;
  onInlineContentChange: (nodeId: WorkflowNodeId, document: RichTextDocument) => void;
  onCloseInlineEdit: () => void;
  onExpandInlineEdit: (nodeId: WorkflowNodeId) => void;
  onComposerClose: () => void;
  onExpandTextEditor: (nodeId: WorkflowNodeId) => void;
  onPromptCommit: (nodeId: WorkflowNodeId, prompt: string) => void;
  /** 节点业务任务提交（smart-clip/director）：→ 节点业务 execution，非全局 Agent 预填。 */
  onSubmitNodeTask: NodeTaskSubmitFn;
  onSwitchModel: (modelId: string) => void | Promise<void>;
  onRemoveComposerReference: (edgeId: string) => void;
  onAddComposerReference?: (sourceNodeId: WorkflowNodeId, targetNodeId: WorkflowNodeId) => void;
  onAddComposerReferenceFromAsset?: (targetNodeId: WorkflowNodeId, item: { assetId: string; label: string; previewUrl?: string }) => void;
  onComposerSubmission: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string, options?: { draft?: Omit<ComposerDraft, "clientRequestId">; imageIndex?: number; deriveToNewNode?: boolean }) => void;
  onArrangeSelection: () => void;
  onDuplicateSelection: () => void;
  onGroupSelection: () => void;
  onAddSelectionToChat: () => void;
  onSaveSelectionToAssets?: () => void;
  onBatchDownloadSelection?: () => void;
  onRunSelection?: () => void;
  onCloseMenu: () => void;
  onPickMenu: (kind: WorkflowNodeKind) => void;
  onPickMenuResource: (action: "upload" | "history") => void;
  getNodeTitle: (nodeId: WorkflowNodeId) => string;
  onCloseQuickConnect: () => void;
  onPickQuickConnect: (kind: QuickConnectOption["kind"]) => void;
};

export function CanvasStageNodeLayer({
  stageNodes, visibleNodes, stageEdges, referenceEdges, nodeMap, groups, selectedEdgeId, selectedNodeId,
  selectedNodeIds, highlightedNodeIds, connectionDraft, connectionPreview, dragDraft, multiDragDraft,
  selectedNode, composerNodeId, editingTextNodeId, composerScreenWidth, canvasZoom, canvasPan, composerViewportSize, projectId, modelCatalog,
  currentModel, referencePickActive, menuOpen, menuAnchorLabel, menuPosition, quickConnect, quickConnectOptions,
  legalInputIds, legalOutputIds, multiSelectNodes, runnableSelectionCount, multiSelectBusy, assetLibrary,
  onReferencePickModeChange, onSelectEdge, onSelectNode, onFocusAgent,
  onOpenDirector, onDownloadText, onPortClick, onPortPointerDown, onDragStart, onResizeStart, onTryAction,
  onMediaDimensions, onGroupFrameDragStart, onGroupAction, onTitleRename, onOpenTextEditor, onInlineContentChange,
  onCloseInlineEdit, onExpandInlineEdit, onComposerClose, onExpandTextEditor, onPromptCommit,
  onSubmitNodeTask, onSwitchModel, onRemoveComposerReference, onAddComposerReference,
  onAddComposerReferenceFromAsset, onComposerSubmission, onArrangeSelection, onDuplicateSelection,
  onGroupSelection, onAddSelectionToChat, onSaveSelectionToAssets, onBatchDownloadSelection, onRunSelection,
  onCloseMenu, onPickMenu, onPickMenuResource, getNodeTitle, onCloseQuickConnect, onPickQuickConnect,
}: CanvasStageNodeLayerProps) {
  const composerTargetId = selectedNode && composerNodeId === selectedNode.id ? selectedNode.id : null;
  // I 引用语法：点行内 token/引用卡的高亮——只点亮上游节点与边，不换选择态
  // （selectNode/selectEdge 都会关掉当前 composer，token 点击必须无镜头/无切换）。
  const [tokenFocus, setTokenFocus] = useState<{ nodeId?: WorkflowNodeId; edgeId?: WorkflowEdgeId } | null>(null);
  useEffect(() => { setTokenFocus(null); }, [composerTargetId]);
  const handleTokenFocus = useCallback((token: { nodeId?: string; edgeId?: string }) => {
    setTokenFocus({ nodeId: token.nodeId as WorkflowNodeId | undefined, edgeId: token.edgeId as WorkflowEdgeId | undefined });
  }, []);
  const selectCard = useCallback((nodeId: WorkflowNodeId, additive?: boolean) => {
    setTokenFocus(null);
    if (referencePickActive && composerTargetId && nodeId !== composerTargetId) {
      onAddComposerReference?.(nodeId, composerTargetId);
      return;
    }
    onSelectNode(nodeId, additive);
  }, [composerTargetId, onAddComposerReference, onSelectNode, referencePickActive]);

  const selectedIds = useMemo(() => {
    const ids = new Set<WorkflowNodeId>(selectedNodeIds ?? []);
    if (selectedNodeId) ids.add(selectedNodeId);
    return ids;
  }, [selectedNodeId, selectedNodeIds]);
  const { visualStateFor, onDraftHoverNode } = useNodeVisualState({
    stageEdges,
    selectedIds,
    highlightIds: highlightedNodeIds,
    tokenFocusNodeId: tokenFocus?.nodeId ?? null,
    composerTargetId,
    referencePickActive,
    connectionDraftActive: connectionDraft !== null,
  });
  const { toolbarNode, onHoverNode, keepHeadBar, hideHeadBar } = useNodeHeadbar({
    nodeMap,
    dragging: Boolean(dragDraft?.nodeId) || Boolean(multiDragDraft?.ids?.length),
  });

  // I3：referencePickActive 是 stage 内部权威态（含 banner「返回节点」的退出路径），
  // 这里拿 prop 镜像成事件，供 workspace 层在 viewportClassName 拼 mode-reference-pick。
  useEffect(() => {
    emitReferencePickMode(referencePickActive);
    return () => emitReferencePickMode(false);
  }, [referencePickActive]);

  // data-ref-pickable 三态（拾取激活时才挂）：0=composer 宿主自身 / connected=已连 /
  // 1=其余可引用节点。光标全部由 mode-reference-pick 的 CSS 后代选择器驱动。
  const refPickableFor = useMemo(() => {
    if (!referencePickActive || !selectedNode || !composerTargetId) return null;
    const connectedIds = new Set(
      getIncomingComposerReferences(selectedNode, referenceEdges, nodeMap).map((reference) => reference.sourceNodeId),
    );
    return (nodeId: WorkflowNodeId): "0" | "1" | "connected" => refPickableState(nodeId, composerTargetId, connectedIds);
  }, [referencePickActive, selectedNode, composerTargetId, referenceEdges, nodeMap]);

  // 导演台卡面缩略图的内容读取：previewNodeId → 该节点的图片内容或 preview.assets 首帧。
  const readDirectorNodeContent = useCallback((targetNodeId: string | undefined) => {
    const target = targetNodeId ? nodeMap.get(targetNodeId as WorkflowNodeId) : undefined;
    if (!target) return undefined;
    if (target.content?.kind === "image") {
      return target.content.url ?? target.content.base64 ?? getImageContentUrls(target.content.urls)[0];
    }
    return target.preview.assets?.[0];
  }, [nodeMap]);

  return (
    <>
      <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
        <WorkflowEdgeLayer edges={stageEdges} nodesById={nodeMap} selectedEdgeId={selectedEdgeId} selectedNodeId={selectedNodeId} focusedEdgeId={tokenFocus?.edgeId ?? null} onSelectEdge={(edgeId) => { setTokenFocus(null); onSelectEdge(edgeId); }} />
      </svg>
      <GroupLayer groups={groups} nodesById={nodeMap} onGroupFrameDragStart={onGroupFrameDragStart} onGroupAction={onGroupAction} />
      {connectionPreview ? <PreviewLine workflowNodes={nodeMap} preview={connectionPreview} /> : null}
      {stageNodes.map((node) => (
        <WorkflowNodeCard
          key={node.id}
          node={node}
          projectId={projectId}
          dragDraft={dragDraft}
          multiDragDraft={multiDragDraft}
          selected={selectedNodeId === node.id || Boolean(selectedNodeIds?.has(node.id))}
          visualState={visualStateFor(node.id)}
          onDraftHoverNode={onDraftHoverNode}
          onHoverNode={onHoverNode}
          refPickable={refPickableFor?.(node.id)}
          connectionDraft={connectionDraft}
          inputConnectable={legalInputIds.has(node.id)}
          outputConnectable={legalOutputIds.has(node.id)}
          canvasZoom={canvasZoom}
          editing={editingTextNodeId === node.id}
          onSelect={selectCard}
          onFocusAgent={onFocusAgent}
          onOpenDirector={onOpenDirector}
          readNodeContent={readDirectorNodeContent}
          onDownloadText={onDownloadText}
          onPortClick={onPortClick}
          onPortPointerDown={onPortPointerDown}
          onDragStart={onDragStart}
          onResizeStart={onResizeStart}
          onTryAction={onTryAction}
          onMediaDimensions={onMediaDimensions}
          onTitleRename={onTitleRename}
          onStartInlineEdit={onOpenTextEditor}
          onInlineContentChange={onInlineContentChange}
          onCloseInlineEdit={onCloseInlineEdit}
          onExpandInlineEdit={onExpandInlineEdit}
        />
      ))}
      {toolbarNode ? <CanvasNodeHeadBar node={toolbarNode} flipped={toolbarNode.box.y * canvasZoom + canvasPan.y < 112} editing={editingTextNodeId === toolbarNode.id} onKeep={keepHeadBar} onLeave={hideHeadBar} /> : null}
      {selectedNode && composerTargetId && editingTextNodeId !== selectedNode.id && selectedNode.kind !== "text" && isLocalComposerNode(selectedNode) ? (
        <ComposerAnchor
          node={selectedNode}
          projectId={projectId}
          references={getIncomingComposerReferences(selectedNode, referenceEdges, nodeMap)}
          pickableNodes={visibleNodes}
          assetLibrary={assetLibrary}
          screenWidth={composerScreenWidth}
          canvasZoom={canvasZoom}
          canvasPan={canvasPan}
          viewportSize={composerViewportSize}
          models={modelCatalog}
          currentModel={currentModel}
          onClose={onComposerClose}
          onOpenTextEditor={() => onOpenTextEditor(selectedNode.id)}
          onExpandTextEditor={() => onExpandTextEditor(selectedNode.id)}
          onPromptCommit={(prompt) => onPromptCommit(selectedNode.id, prompt)}
          onSwitchModel={onSwitchModel}
          onRemoveReference={onRemoveComposerReference}
          onAddReferenceFromNode={(sourceId) => onAddComposerReference?.(sourceId, selectedNode.id)}
          onAddReferenceFromAsset={(item) => onAddComposerReferenceFromAsset?.(selectedNode.id, item)}
          onReferencePickModeChange={onReferencePickModeChange}
          onSubmissionChange={(submission, prompt, draft, options) => onComposerSubmission(selectedNode.id, submission, prompt, { draft, deriveToNewNode: options?.deriveToNewNode })}
          onTokenFocus={handleTokenFocus}
        />
      ) : null}
      {selectedNode && composerTargetId && editingTextNodeId !== selectedNode.id && selectedNode.kind === "text" && isLocalComposerNode(selectedNode) ? <NodeComposerDialog node={selectedNode} projectId={projectId} references={getIncomingComposerReferences(selectedNode, referenceEdges, nodeMap)} pickableNodes={visibleNodes} assetLibrary={assetLibrary} models={modelCatalog} currentModel={currentModel} onClose={onComposerClose} onOpenTextEditor={() => onOpenTextEditor(selectedNode.id)} onExpandTextEditor={() => onExpandTextEditor(selectedNode.id)} onPromptCommit={(prompt) => onPromptCommit(selectedNode.id, prompt)} onSwitchModel={onSwitchModel} onRemoveReference={onRemoveComposerReference} onAddReferenceFromNode={(sourceId) => onAddComposerReference?.(sourceId, selectedNode.id)} onAddReferenceFromAsset={(item) => onAddComposerReferenceFromAsset?.(selectedNode.id, item)} onTokenFocus={handleTokenFocus} onReferencePickModeChange={onReferencePickModeChange} onSubmissionChange={(submission, prompt, draft, options) => onComposerSubmission(selectedNode.id, submission, prompt, { draft, deriveToNewNode: options?.deriveToNewNode })} /> : null}
      {selectedNode && composerTargetId && editingTextNodeId !== selectedNode.id && isTaskComposerNode(selectedNode) ? (
        <TaskComposerAnchor
          node={selectedNode}
          projectId={projectId}
          references={getIncomingComposerReferences(selectedNode, referenceEdges, nodeMap)}
          pickableNodes={visibleNodes}
          assetLibrary={assetLibrary}
          screenWidth={composerScreenWidth}
          canvasZoom={canvasZoom}
          canvasPan={canvasPan}
          viewportSize={composerViewportSize}
          onClose={onComposerClose}
          onPromptCommit={(prompt) => onPromptCommit(selectedNode.id, prompt)}
          onSubmitTask={onSubmitNodeTask}
          onOpenDirector={onOpenDirector}
          onRemoveReference={onRemoveComposerReference}
          onAddReferenceFromNode={(sourceId) => onAddComposerReference?.(sourceId, selectedNode.id)}
          onAddReferenceFromAsset={(item) => onAddComposerReferenceFromAsset?.(selectedNode.id, item)}
          onTokenFocus={handleTokenFocus}
        />
      ) : null}
      <MultiSelectLayer
        nodes={multiSelectNodes}
        onGroupDragStart={(event) => { const first = multiSelectNodes[0]; if (first) onDragStart(first.id, event); }}
        busy={multiSelectBusy}
        onArrange={onArrangeSelection}
        onDuplicate={onDuplicateSelection}
        onGroup={onGroupSelection}
        onAddToChat={onAddSelectionToChat}
        onSaveToAssets={onSaveSelectionToAssets}
        onBatchDownload={onBatchDownloadSelection}
        onRunSelection={onRunSelection}
        runnableCount={runnableSelectionCount}
      />
      {menuOpen ? <WorkflowNodeMenu anchorLabel={menuAnchorLabel} position={menuPosition} onClose={onCloseMenu} onPick={onPickMenu} onPickResource={onPickMenuResource} /> : null}
      {quickConnect ? <NodeQuickConnectPanel anchorTitle={getNodeTitle(quickConnect.anchorNodeId)} position={quickConnect.position} options={quickConnectOptions} onClose={onCloseQuickConnect} onPick={onPickQuickConnect} /> : null}
    </>
  );
}

function PreviewLine({ workflowNodes, preview }: { workflowNodes: Map<string, WorkflowNode>; preview: ConnectionPreview }) {
  const node = workflowNodes.get(preview.nodeId);
  if (!node) return null;
  const path = buildPreviewCurve(getPortPoint(node, preview.side), preview, preview.side);
  return <svg className="pointer-events-none absolute inset-0 z-20 size-full overflow-visible" aria-hidden="true"><path d={path} data-connection-preview-path fill="none" stroke="var(--color-canvas-emphasis)" strokeOpacity={0.75} strokeWidth="2" strokeLinecap="round" strokeDasharray="7 7" /><circle cx={preview.x} cy={preview.y} r="3.5" fill="var(--color-canvas-emphasis)" data-connection-preview-dot /></svg>;
}

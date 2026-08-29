"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

import type { ComposerSubmission, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import {
  type NodeGroup,
  type RichTextDocument,
  type TryActionKind,
  type WorkflowEdge,
  type WorkflowEdgeId,
  type WorkflowNode,
  type WorkflowNodeId,
  type WorkflowPoint,
  type WorkflowPortSide,
} from "@/lib/zhiying/workflow-model";
import { NodeLocalComposer, isLocalComposerNode } from "@/components/canvas/node-local-composer";
import { getIncomingComposerReferences } from "@/components/canvas/composer-reference-utils";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";
import { NodeQuickConnectPanel, type QuickConnectOption } from "@/components/canvas/node-quick-connect-panel";
import { GroupLayer, MultiSelectLayer } from "./multi-select-layer";
import { WorkflowNodeMenu } from "./workflow-node-menu";
import { WorkflowNodeCard } from "./workflow-node-card";
import { WorkflowEdgeLayer } from "./workflow-edge-layer";
import { buildCurve, getPortPoint } from "./canvas-utils";

import { applyCanvasPatternAttributes, cullEdges, cullNodes, worldViewportRect } from "./canvas-viewport-utils";
import type { ConnectionDraft, ConnectionPreview, QuickConnectRequest } from "./canvas-types";

function CanvasStageImpl({
  viewportRef,
  rootRef,
  patternRef,
  dotRef,
  viewportClassName,
  canvasZoom,
  canvasPan,
  canvasZoomRef,
  canvasPanRef,
  canvasGridSize,
  canvasDotRadius,
  displayedEdges,
  referenceEdges,
  projectId,
  nodeMap,
  selectedEdgeId,
  selectedNodeId,
  selectedNodeIds,
  visibleNodes,
  highlightedNodeIds,
  connectionDraft,
  connectionPreview,
  dragDraft,
  multiDragDraft,
  selectedNode,
  composerNodeId,
  editingTextNodeId,
  modelCatalog,
  currentModel,
  menuOpen,
  menuAnchorLabel,
  menuPosition,
  quickConnect,
  quickConnectOptions,
  groups,
  multiSelectNodes,
  onArrangeSelection,
  onDuplicateSelection,
  onGroupSelection,
  onAddSelectionToChat,
  onSaveSelectionToAssets,
  onBatchDownloadSelection,
  onRunSelection,
  runnableSelectionCount = 0,
  multiSelectBusy = false,
  onBackgroundClick,
  onDoubleClick,
  onContextMenu,
  onPointerDown,
  marqueeRect,
  onDrop,
  onSelectEdge, onDeleteEdge, onReconnectEdge,
  onSelectNode,
  onFocusAgent,
  _onOpenMenu,
  onOpenDirector,
  onDownloadText,
  onPortClick,
  onPortPointerDown,
  onDragStart,
  onResizeStart,
  onTryAction,
  onMediaDimensions,
  onGroupFrameDragStart,
  onTitleRename,
  onInlineContentChange,
  onCloseInlineEdit,
  onExpandInlineEdit,
  onComposerClose,
  onOpenTextEditor,
  onExpandTextEditor,
  onPromptCommit,
  onSwitchModel,
  onRemoveComposerReference,
  onAddComposerReference,
  onAddComposerReferenceFromAsset,
  assetLibrary,
  onComposerSubmission,
  onCloseMenu,
  onPickMenu,
  onPickMenuResource,
  getNodeTitle,
  onCloseQuickConnect,
  onPickQuickConnect,
  isLegalConnectionTarget,
  onEnsureComposerInView,
  dragExemptNodeIds,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  rootRef: RefObject<HTMLDivElement | null>;
  patternRef: RefObject<SVGPatternElement | null>;
  dotRef: RefObject<SVGCircleElement | null>;
  viewportClassName: string;
  canvasZoom: number;
  canvasPan: { x: number; y: number };
  /** 命令式视口快路径的事实源（滚轮/动画/小地图直写 DOM）；渲染后据此重申 transform，
      避免任何无关重渲染用过期 state 把画布拉回原位。 */
  canvasZoomRef: { current: number };
  canvasPanRef: { current: { x: number; y: number } };
  canvasGridSize: number;
  canvasDotRadius: number;
  displayedEdges: WorkflowEdge[];
  referenceEdges: WorkflowEdge[];
  projectId?: string;
  nodeMap: Map<WorkflowNodeId, WorkflowNode>;
  selectedEdgeId: WorkflowEdgeId | null;
  selectedNodeId: WorkflowNodeId | null;
  selectedNodeIds?: Set<WorkflowNodeId>;
  visibleNodes: WorkflowNode[];
  highlightedNodeIds: Set<WorkflowNodeId>;
  connectionDraft: ConnectionDraft | null;
  dragDraft: { nodeId: string | null } | null; multiDragDraft: { ids?: string[] } | null;
  connectionPreview: ConnectionPreview | null;
  selectedNode?: WorkflowNode;
  composerNodeId: WorkflowNodeId | null;
  editingTextNodeId: WorkflowNodeId | null;
  modelCatalog: ModelCatalogItem[];
  currentModel: string;
  menuOpen: boolean;
  menuAnchorLabel: string | null;
  menuPosition: WorkflowPoint | null;
  quickConnect: QuickConnectRequest | null;
  quickConnectOptions: QuickConnectOption[];
  groups: NodeGroup[];
  multiSelectNodes: WorkflowNode[];
  onArrangeSelection: () => void;
  onDuplicateSelection: () => void;
  onGroupSelection: () => void;
  onAddSelectionToChat: () => void;
  onSaveSelectionToAssets?: () => void;
  onBatchDownloadSelection?: () => void;
  /** 打组运行（run-selection-generation）。 */
  onRunSelection?: () => void;
  runnableSelectionCount?: number;
  multiSelectBusy?: boolean;
  onBackgroundClick: React.MouseEventHandler<HTMLElement>;
  onDoubleClick: React.MouseEventHandler<HTMLElement>;
  onContextMenu: React.MouseEventHandler<HTMLElement>;
  onPointerDown: React.PointerEventHandler<HTMLElement>;
  marqueeRect?: { left: number; top: number; width: number; height: number } | null;
  onDrop: React.DragEventHandler<HTMLDivElement>;
  onSelectEdge: (edgeId: WorkflowEdgeId) => void; onDeleteEdge: (edgeId: WorkflowEdgeId) => void; onReconnectEdge?: (edgeId: WorkflowEdgeId) => void;
  onSelectNode: (nodeId: WorkflowNodeId, additive?: boolean) => void;
  onFocusAgent: (nodeId: WorkflowNodeId) => void;
  /** 预留：节点卡已不再使用 onOpenAdd 入口（菜单走画布右键/工具栏）。 */
  _onOpenMenu?: (nodeId: WorkflowNodeId) => void;
  onOpenDirector: (nodeId: WorkflowNodeId) => void;
  onDownloadText: (node: WorkflowNode) => void;
  onPortClick: (nodeId: WorkflowNodeId, side: WorkflowPortSide) => void;
  onPortPointerDown: (nodeId: WorkflowNodeId, side: WorkflowPortSide, event: React.PointerEvent<HTMLButtonElement>) => void;
  onDragStart: (nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLElement>) => void;
  onResizeStart: (nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLButtonElement>) => void;
  onTryAction: (action: TryActionKind, nodeId: WorkflowNodeId) => void;
  onMediaDimensions?: (nodeId: WorkflowNodeId, width: number, height: number) => void;
  /** 组框整体拖动：直接以成员集合起多选拖拽并选中整组。 */
  onGroupFrameDragStart?: (nodeIds: WorkflowNodeId[], event: React.PointerEvent<HTMLElement>) => void;
  onTitleRename: (nodeId: WorkflowNodeId, title: string) => void;
  onInlineContentChange: (nodeId: WorkflowNodeId, document: RichTextDocument) => void;
  onCloseInlineEdit: () => void;
  onExpandInlineEdit: (nodeId: WorkflowNodeId) => void;
  onComposerClose: () => void;
  onOpenTextEditor: (nodeId: WorkflowNodeId) => void;
  onExpandTextEditor: (nodeId: WorkflowNodeId) => void;
  onPromptCommit: (nodeId: WorkflowNodeId, prompt: string) => void;
  onSwitchModel: (modelId: string) => void | Promise<void>;
  onRemoveComposerReference: (edgeId: string) => void;
  onAddComposerReference?: (sourceNodeId: WorkflowNodeId, targetNodeId: WorkflowNodeId) => void;
  onAddComposerReferenceFromAsset?: (targetNodeId: WorkflowNodeId, item: { assetId: string; label: string; previewUrl?: string }) => void;
  assetLibrary?: import("@/lib/zhiying/asset-model").AssetLibrary | null;
  onComposerSubmission: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string) => void;
  onCloseMenu: () => void;
  onPickMenu: (kind: Parameters<typeof WorkflowNodeMenu>[0]["onPick"] extends (kind: infer K) => void ? K : never) => void;
  /** 添加资源动作（§三.01）：上传 / 从生成历史选择。 */
  onPickMenuResource: (action: "upload" | "history") => void;
  getNodeTitle: (nodeId: WorkflowNodeId) => string;
  onCloseQuickConnect: () => void;
  onPickQuickConnect: (kind: QuickConnectOption["kind"]) => void;
  isLegalConnectionTarget: (nodeId: WorkflowNodeId, side: WorkflowPortSide) => boolean;
  onEnsureComposerInView?: (node: WorkflowNode) => void;
  /** 千节点性能 L1 拖拽豁免：正在拖拽/多选拖拽/resize 的节点 id 集合。
   *  这些节点及其邻接边必须留在渲染列表内——拖拽帧是 DOM 直写（transform/路径 d），
   *  节点一旦被裁剪卸载，直写找不到目标，拖拽预览断裂。 */
  dragExemptNodeIds?: Set<WorkflowNodeId>;
}) {
  const [referencePickActive, setReferencePickActive] = useState(false);
  const composerTargetId = selectedNode && composerNodeId === selectedNode.id ? selectedNode.id : null;
  // 千节点性能 L1：视口裁剪。世界坐标 AABB（屏幕视口逆变换 + buffer 环）内的
  // 节点/边才渲染；视口未测量（SSR/测试环境 0×0）退化为全量，行为不变。
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const measure = () => setViewportSize({ width: viewport.clientWidth, height: viewport.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [viewportRef]);
  const worldViewport = useMemo(() => worldViewportRect(canvasPan, canvasZoom, viewportSize), [canvasPan, canvasZoom, viewportSize]);
  const stageNodes = useMemo(() => cullNodes(visibleNodes, worldViewport, dragExemptNodeIds), [visibleNodes, worldViewport, dragExemptNodeIds]);
  const stageEdges = useMemo(() => cullEdges(displayedEdges, nodeMap, worldViewport, dragExemptNodeIds), [displayedEdges, nodeMap, worldViewport, dragExemptNodeIds]);

  // 连线合法性集合：拖拽期间每节点 O(1) 查表（此前每节点每渲染两次扫全边）。
  const legalInputIds = useMemo(() => {
    const set = new Set<WorkflowNodeId>();
    for (const node of visibleNodes) if (isLegalConnectionTarget(node.id, "input")) set.add(node.id);
    return set;
  }, [visibleNodes, isLegalConnectionTarget]);
  const legalOutputIds = useMemo(() => {
    const set = new Set<WorkflowNodeId>();
    for (const node of visibleNodes) if (isLegalConnectionTarget(node.id, "output")) set.add(node.id);
    return set;
  }, [visibleNodes, isLegalConnectionTarget]);

  // 节点卡稳定回调（首参 nodeId）：WorkflowNodeCard 的 memo 边界依赖这些引用稳定。
  const handleCardSelect = useCallback((nodeId: WorkflowNodeId, additive?: boolean) => {
    if (referencePickActive && composerTargetId && nodeId !== composerTargetId) {
      onAddComposerReference?.(nodeId, composerTargetId);
      return;
    }
    onSelectNode(nodeId, additive);
  }, [composerTargetId, onAddComposerReference, onSelectNode, referencePickActive]);
  const handleCardFocusAgent = useCallback((nodeId: WorkflowNodeId) => onFocusAgent(nodeId), [onFocusAgent]);
  const handleCardPortClick = useCallback((nodeId: WorkflowNodeId, side: WorkflowPortSide) => onPortClick(nodeId, side), [onPortClick]);
  const handleCardPortPointerDown = useCallback((nodeId: WorkflowNodeId, side: WorkflowPortSide, event: React.PointerEvent<HTMLButtonElement>) => onPortPointerDown(nodeId, side, event), [onPortPointerDown]);
  const handleCardDragStart = useCallback((nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLElement>) => onDragStart(nodeId, event), [onDragStart]);
  const handleCardResizeStart = useCallback((nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLButtonElement>) => onResizeStart(nodeId, event), [onResizeStart]);
  const handleCardTryAction = useCallback((action: TryActionKind, nodeId: WorkflowNodeId) => onTryAction(action, nodeId), [onTryAction]);
  const handleCardInlineChange = useCallback((nodeId: WorkflowNodeId, document: RichTextDocument) => onInlineContentChange(nodeId, document), [onInlineContentChange]);
  // Composer 进视口：每个 composer 目标只 ensure 一次。此前 onEnsureComposerInView
  // 每渲染新引用 + box 依赖，用户平移画布后 effect 重跑把视口拉回（「拖拽回来」）。
  const ensuredComposerRef = useRef<string | null>(null);
  useEffect(() => {
    if (!composerTargetId || !selectedNode || !onEnsureComposerInView) return;
    if (ensuredComposerRef.current === composerTargetId) return;
    ensuredComposerRef.current = composerTargetId;
    onEnsureComposerInView(selectedNode);
  }, [composerTargetId, selectedNode, onEnsureComposerInView]);
  // 每次渲染后以 ref 重申 transform：滚轮/动画/小地图是命令式直写 DOM 的快路径，
  // ref 是事实源；否则任何无关重渲染（poller/自动保存）会拿过期 state 把画布拉回。
  // 网格 pattern 属性同理（滚轮缩放帧直写 pattern/dot，state 提交前是旧值）。
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const pan = canvasPanRef.current;
    const zoom = canvasZoomRef.current || 1;
    root.style.transform = `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`;
    applyCanvasPatternAttributes(patternRef.current, dotRef.current, pan, zoom);
  });

  return (
    <div ref={viewportRef} className={viewportClassName} data-canvas-viewport onClick={onBackgroundClick} onDoubleClick={onDoubleClick} onContextMenu={onContextMenu} onPointerDown={onPointerDown} onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
        {marqueeRect ? <div aria-hidden="true" className="pointer-events-none absolute z-30 rounded-[2px] border border-[#4c8dff] bg-[#4c8dff]/15 shadow-card" style={{ left: marqueeRect.left, top: marqueeRect.top, width: marqueeRect.width, height: marqueeRect.height }} /> : null}
        {referencePickActive ? (
          <div className="pointer-events-none absolute inset-x-0 top-3 z-40 flex justify-center" data-reference-pick-banner>
            <div className="pointer-events-auto rounded-full border border-accent-info/40 bg-surface-popover/95 px-4 py-1.5 text-[12px] text-sky-100 shadow-lg">
              从画布选择参考
              <button type="button" className="ml-3 text-accent-info underline-offset-2 hover:underline" onClick={() => setReferencePickActive(false)}>返回节点</button>
            </div>
          </div>
        ) : null}
      <svg className="pointer-events-none absolute inset-0 z-0 size-full" aria-hidden="true"><defs><pattern ref={patternRef} id="zhiying-canvas-dot-pattern" width={canvasGridSize} height={canvasGridSize} patternUnits="userSpaceOnUse" patternTransform={`translate(${canvasPan.x} ${canvasPan.y})`}><circle ref={dotRef} cx={canvasDotRadius} cy={canvasDotRadius} r={canvasDotRadius} className="fill-ink-floor/50 dark:fill-[#474747]" /></pattern></defs><rect width="100%" height="100%" fill="url(#zhiying-canvas-dot-pattern)" /></svg>
            <div ref={rootRef} className="absolute inset-0 touch-manipulation" style={{ transform: `translate3d(${canvasPan.x}px, ${canvasPan.y}px, 0) scale(${canvasZoom})`, transformOrigin: "0 0", overflow: "visible" }} data-canvas-root>
        <svg className="pointer-events-none absolute inset-0 size-full overflow-visible text-white/10" aria-hidden="true"><WorkflowEdgeLayer edges={stageEdges} nodesById={nodeMap} selectedEdgeId={selectedEdgeId} selectedNodeId={selectedNodeId} canvasZoom={canvasZoom} onSelectEdge={onSelectEdge} onDeleteEdge={onDeleteEdge} onReconnectEdge={onReconnectEdge} selectedControlsInOverlay /></svg>
        <GroupLayer groups={groups} nodesById={nodeMap} onGroupFrameDragStart={onGroupFrameDragStart} />
        {connectionPreview ? <PreviewLine workflowNodes={nodeMap} preview={connectionPreview} /> : null}
        {stageNodes.map((node) => <WorkflowNodeCard key={node.id} node={node} dragDraft={dragDraft} multiDragDraft={multiDragDraft} selected={selectedNodeId === node.id || Boolean(selectedNodeIds?.has(node.id))} highlighted={highlightedNodeIds.has(node.id) || (referencePickActive && node.id !== composerTargetId)} connectionDraft={connectionDraft} inputConnectable={legalInputIds.has(node.id)} outputConnectable={legalOutputIds.has(node.id)} canvasZoom={canvasZoom} editing={editingTextNodeId === node.id} onSelect={handleCardSelect} onFocusAgent={handleCardFocusAgent} onOpenDirector={onOpenDirector} onDownloadText={onDownloadText} onPortClick={handleCardPortClick} onPortPointerDown={handleCardPortPointerDown} onDragStart={handleCardDragStart} onResizeStart={handleCardResizeStart} onTryAction={handleCardTryAction} onMediaDimensions={onMediaDimensions} onTitleRename={onTitleRename} onStartInlineEdit={onOpenTextEditor} onInlineContentChange={handleCardInlineChange} onCloseInlineEdit={onCloseInlineEdit} onExpandInlineEdit={onExpandInlineEdit} />)}
        {selectedNode && composerNodeId === selectedNode.id && editingTextNodeId !== selectedNode.id && isLocalComposerNode(selectedNode) ? <ComposerAnchor node={selectedNode} projectId={projectId} references={getIncomingComposerReferences(selectedNode, referenceEdges, nodeMap)} pickableNodes={visibleNodes} assetLibrary={assetLibrary} canvasZoom={canvasZoom} models={modelCatalog} currentModel={currentModel} onClose={onComposerClose} onOpenTextEditor={() => onOpenTextEditor(selectedNode.id)} onExpandTextEditor={() => onExpandTextEditor(selectedNode.id)} onPromptCommit={(prompt) => onPromptCommit(selectedNode.id, prompt)} onSwitchModel={onSwitchModel} onRemoveReference={onRemoveComposerReference} onAddReferenceFromNode={(sourceId) => onAddComposerReference?.(sourceId, selectedNode.id)} onAddReferenceFromAsset={(item) => onAddComposerReferenceFromAsset?.(selectedNode.id, item)} onReferencePickModeChange={setReferencePickActive} onSubmissionChange={(submission, prompt) => onComposerSubmission(selectedNode.id, submission, prompt)} /> : null}
        <MultiSelectLayer nodes={multiSelectNodes} zoom={canvasZoom} onGroupDragStart={(event) => { const first = multiSelectNodes[0]; if (first) onDragStart(first.id, event); }} busy={multiSelectBusy} onArrange={onArrangeSelection} onDuplicate={onDuplicateSelection} onGroup={onGroupSelection} onAddToChat={onAddSelectionToChat} onSaveToAssets={onSaveSelectionToAssets} onBatchDownload={onBatchDownloadSelection} onRunSelection={onRunSelection} runnableCount={runnableSelectionCount} />
        {menuOpen ? <WorkflowNodeMenu anchorLabel={menuAnchorLabel} position={menuPosition} zoom={canvasZoom} onClose={onCloseMenu} onPick={onPickMenu} onPickResource={onPickMenuResource} /> : null}
        {quickConnect ? <NodeQuickConnectPanel anchorTitle={getNodeTitle(quickConnect.anchorNodeId)} position={quickConnect.position} zoom={canvasZoom} options={quickConnectOptions} onClose={onCloseQuickConnect} onPick={onPickQuickConnect} /> : null} <svg className="pointer-events-none absolute inset-0 z-30 size-full overflow-visible text-white/10" aria-hidden="false"><WorkflowEdgeLayer edges={stageEdges} nodesById={nodeMap} selectedEdgeId={selectedEdgeId} selectedNodeId={selectedNodeId} canvasZoom={canvasZoom} onSelectEdge={onSelectEdge} onDeleteEdge={onDeleteEdge} onReconnectEdge={onReconnectEdge} controlsOnly /></svg>
      </div>
    </div>
  );
}

function PreviewLine({ workflowNodes, preview }: { workflowNodes: Map<string, WorkflowNode>; preview: ConnectionPreview }) {
  const node = workflowNodes.get(preview.nodeId);
  if (!node) return null;
  const path = buildCurve(getPortPoint(node, preview.side), preview);
  return <svg className="pointer-events-none absolute inset-0 z-20 size-full overflow-visible" aria-hidden="true"><path d={path} className="fill-none stroke-accent-info/75" strokeWidth="2" strokeLinecap="round" strokeDasharray="7 7" /><circle cx={preview.x} cy={preview.y} r="3.5" fill="#35c3ec" /></svg>;
}

function ComposerAnchor({ node, projectId, references, pickableNodes, assetLibrary, canvasZoom, models, currentModel, onClose, onOpenTextEditor, onExpandTextEditor, onPromptCommit, onSwitchModel, onRemoveReference, onAddReferenceFromNode, onAddReferenceFromAsset, onReferencePickModeChange, onSubmissionChange }: {
  node: WorkflowNode; projectId?: string; references: ComposerReferenceCard[]; pickableNodes: WorkflowNode[];
  assetLibrary?: import("@/lib/zhiying/asset-model").AssetLibrary | null; canvasZoom: number; models: ModelCatalogItem[]; currentModel: string;
  onClose: () => void; onOpenTextEditor: () => void; onExpandTextEditor: () => void; onPromptCommit: (prompt: string) => void;
  onSwitchModel: (modelId: string) => void | Promise<void>; onRemoveReference: (edgeId: string) => void;
  onAddReferenceFromNode: (sourceNodeId: WorkflowNodeId) => void;
  onAddReferenceFromAsset?: (item: { assetId: string; label: string; previewUrl?: string }) => void;
  onReferencePickModeChange: (active: boolean) => void;
  onSubmissionChange: (submission: ComposerSubmission, prompt: string) => void;
}) {
  return <div style={{ position: "absolute", left: node.box.x + node.box.width / 2, top: node.box.y + node.box.height + 8, width: 0, height: 0, pointerEvents: "none" }} data-composer-anchor aria-hidden="true"><NodeLocalComposer node={node} projectId={projectId} references={references} pickableNodes={pickableNodes} assetLibrary={assetLibrary} onRemoveReference={onRemoveReference} onAddReferenceFromNode={onAddReferenceFromNode} onAddReferenceFromAsset={onAddReferenceFromAsset} onReferencePickModeChange={onReferencePickModeChange} models={models} currentModel={currentModel} style={{ position: "absolute", left: -330, top: 0, transform: `scale(${1 / canvasZoom})`, transformOrigin: "center top", pointerEvents: "auto" }} onClose={onClose} onOpenTextEditor={onOpenTextEditor} onExpandTextEditor={onExpandTextEditor} onPromptCommit={onPromptCommit} onSwitchModel={onSwitchModel} onSubmissionChange={onSubmissionChange} /></div>;
}

/**
 * Stage 级 memo 边界：配合 view 层 useCallback 化的 props，banner 消退/Agent
 * 流式/非画布 state 更新不再重渲整棵画布（节点级由 WorkflowNodeCard memo 兜底）。
 */
export const CanvasStage = memo(CanvasStageImpl);

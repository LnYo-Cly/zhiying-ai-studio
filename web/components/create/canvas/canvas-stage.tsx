"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

import {
  type RichTextDocument,
  type TryActionKind,
  type WorkflowNodeId,
  type WorkflowPortSide,
} from "@/lib/zhiying/workflow-model";
import type { CanvasStageProps } from "./canvas-stage-types";
import { CanvasStageNodeLayer } from "./canvas-stage-node-layer";
import { PileGalleryMount } from "./pile-gallery-overlay";
import { getComposerScreenWidth } from "@/components/canvas/composer-geometry";

import { applyCanvasPatternAttributes, cullEdges, cullNodes, worldViewportRect } from "./canvas-viewport-utils";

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
  gridStyle = "dot",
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
  onOpenDirector,
  onDownloadText,
  onPortClick,
  onPortPointerDown,
  onDragStart,
  onResizeStart,
  onTryAction,
  onMediaDimensions,
  onGroupFrameDragStart,
  onGroupAction,
  onTitleRename,
  onInlineContentChange,
  onCloseInlineEdit,
  onExpandInlineEdit,
  onComposerClose,
  onOpenTextEditor,
  onExpandTextEditor,
  onPromptCommit,
  onInstructionSubmit,
  onNodeContentChange,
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
}: CanvasStageProps) {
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
  const composerScreenWidth = getComposerScreenWidth(viewportSize.width);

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
        {marqueeRect ? <div aria-hidden="true" data-canvas-marquee className="pointer-events-none absolute z-30 rounded-[2px] border border-dashed border-accent-info bg-accent-info/15 shadow-card" style={{ left: marqueeRect.left, top: marqueeRect.top, width: marqueeRect.width, height: marqueeRect.height }} /> : null}
        {referencePickActive ? (
          <div className="pointer-events-none absolute inset-x-0 top-3 z-40 flex justify-center" data-reference-pick-banner>
            <div className="pointer-events-auto rounded-full border border-accent-info/40 bg-surface-popover/95 px-4 py-1.5 text-[12px] text-sky-100 shadow-lg">
              从画布选择参考
              <button type="button" className="ml-3 rounded-full px-1.5 font-bold text-accent-info transition hover:bg-accent-info/15" onClick={() => setReferencePickActive(false)}>返回节点</button>
            </div>
          </div>
        ) : null}
      {gridStyle !== "none" ? (
        <svg className="pointer-events-none absolute inset-0 z-0 size-full" aria-hidden="true"><defs><pattern ref={patternRef} id="zhiying-canvas-dot-pattern" width={canvasGridSize} height={canvasGridSize} patternUnits="userSpaceOnUse" patternTransform={`translate(${canvasPan.x} ${canvasPan.y})`}>{gridStyle === "line" ? (
          <path ref={dotRef as RefObject<SVGPathElement>} d={`M ${canvasGridSize} 0 L 0 0 0 ${canvasGridSize}`} fill="none" strokeWidth={1} className="stroke-ink-floor/30 dark:stroke-[#2a2f36]" />
        ) : (
          <circle ref={dotRef as RefObject<SVGCircleElement>} cx={canvasDotRadius} cy={canvasDotRadius} r={canvasDotRadius} className="fill-ink-floor/50 dark:fill-[#474747]" />
        )}</pattern></defs><rect width="100%" height="100%" fill="url(#zhiying-canvas-dot-pattern)" /></svg>
      ) : null}
            <div ref={rootRef} className="absolute inset-0 touch-manipulation" style={{ transform: `translate3d(${canvasPan.x}px, ${canvasPan.y}px, 0) scale(${canvasZoom})`, transformOrigin: "0 0", overflow: "visible" }} data-canvas-root>
        <CanvasStageNodeLayer
          stageNodes={stageNodes}
          visibleNodes={visibleNodes}
          stageEdges={stageEdges}
          referenceEdges={referenceEdges}
          nodeMap={nodeMap}
          groups={groups}
          selectedEdgeId={selectedEdgeId}
          selectedNodeId={selectedNodeId}
          selectedNodeIds={selectedNodeIds}
          highlightedNodeIds={highlightedNodeIds}
          connectionDraft={connectionDraft}
          connectionPreview={connectionPreview}
          dragDraft={dragDraft}
          multiDragDraft={multiDragDraft}
          selectedNode={selectedNode}
          composerNodeId={composerNodeId}
          editingTextNodeId={editingTextNodeId}
          composerScreenWidth={composerScreenWidth}
          canvasZoom={canvasZoom}
          projectId={projectId}
          modelCatalog={modelCatalog}
          currentModel={currentModel}
          referencePickActive={referencePickActive}
          menuOpen={menuOpen}
          menuAnchorLabel={menuAnchorLabel}
          menuPosition={menuPosition}
          quickConnect={quickConnect}
          quickConnectOptions={quickConnectOptions}
          legalInputIds={legalInputIds}
          legalOutputIds={legalOutputIds}
          multiSelectNodes={multiSelectNodes}
          runnableSelectionCount={runnableSelectionCount}
          multiSelectBusy={multiSelectBusy}
          assetLibrary={assetLibrary}
          onReferencePickModeChange={setReferencePickActive}
          onSelectEdge={onSelectEdge}
          onDeleteEdge={onDeleteEdge}
          onReconnectEdge={onReconnectEdge}
          onSelectNode={handleCardSelect}
          onFocusAgent={handleCardFocusAgent}
          onOpenDirector={onOpenDirector}
          onDownloadText={onDownloadText}
          onPortClick={handleCardPortClick}
          onPortPointerDown={handleCardPortPointerDown}
          onDragStart={handleCardDragStart}
          onResizeStart={handleCardResizeStart}
          onTryAction={handleCardTryAction}
          onMediaDimensions={onMediaDimensions}
          onGroupFrameDragStart={onGroupFrameDragStart}
          onGroupAction={onGroupAction}
          onTitleRename={onTitleRename}
          onOpenTextEditor={onOpenTextEditor}
          onInlineContentChange={handleCardInlineChange}
          onCloseInlineEdit={onCloseInlineEdit}
          onExpandInlineEdit={onExpandInlineEdit}
          onComposerClose={onComposerClose}
          onExpandTextEditor={onExpandTextEditor}
          onPromptCommit={onPromptCommit}
          onInstructionSubmit={onInstructionSubmit}
          onNodeContentChange={onNodeContentChange}
          onSwitchModel={onSwitchModel}
          onRemoveComposerReference={onRemoveComposerReference}
          onAddComposerReference={onAddComposerReference}
          onAddComposerReferenceFromAsset={onAddComposerReferenceFromAsset}
          onComposerSubmission={onComposerSubmission}
          onArrangeSelection={onArrangeSelection}
          onDuplicateSelection={onDuplicateSelection}
          onGroupSelection={onGroupSelection}
          onAddSelectionToChat={onAddSelectionToChat}
          onSaveSelectionToAssets={onSaveSelectionToAssets}
          onBatchDownloadSelection={onBatchDownloadSelection}
          onRunSelection={onRunSelection}
          onCloseMenu={onCloseMenu}
          onPickMenu={onPickMenu}
          onPickMenuResource={onPickMenuResource}
          getNodeTitle={getNodeTitle}
          onCloseQuickConnect={onCloseQuickConnect}
          onPickQuickConnect={onPickQuickConnect}
        />
      </div>
      {/* G2 ③ 堆叠画廊：堆叠卡 PILE_OPEN_EVENT 开网格浮层（屏幕坐标，不参与世界缩放）。 */}
      <PileGalleryMount groups={groups} nodeMap={nodeMap} onGroupAction={onGroupAction} />
    </div>
  );
}

/**
 * Stage 级 memo 边界：配合 view 层 useCallback 化的 props，banner 消退/Agent
 * 流式/非画布 state 更新不再重渲整棵画布（节点级由 WorkflowNodeCard memo 兜底）。
 */
export const CanvasStage = memo(CanvasStageImpl);

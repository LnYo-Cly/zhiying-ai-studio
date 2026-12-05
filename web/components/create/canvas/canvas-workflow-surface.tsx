"use client";
import { useCallback, useMemo, useState } from "react";
import { createTextNodeContent, markTextEditOpened, type WorkflowDocument, type WorkflowEdgeId, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { submitNodeTask, type NodeTaskRequest } from "@/lib/zhiying/studio-agent/node-task-client";
import { workspaceSnapshotPayload } from "../hooks/agent-session-history";
import { CanvasDetailOverlays } from "./canvas-detail-overlays";
import { CanvasFocusBar } from "./canvas-focus-bar";
import { CanvasToolbar } from "./canvas-toolbar";
import { CanvasStage } from "./canvas-stage";
import { CollabPresenceLayer } from "./collab-presence-layer";
import { getNodeTitle } from "./director-desk-utils";
import { CANVAS_ZOOM_STEP } from "./canvas-types";
import { useStageStabilizedProps } from "./use-stage-stabilized-props";
import { useCanvasFocus } from "./use-canvas-focus";
import { useCanvasModes } from "./use-canvas-modes";
import { useSelectionMediaActions } from "./use-selection-media-actions";
import { CanvasContextMenuLayer } from "./canvas-context-menu-layer";
import { isCanvasFloatingOverlayTarget, shouldOpenCanvasContextMenu } from "../hooks/use-canvas-interactions";
import { isBlankCanvasEvent } from "./canvas-utils";
import { useCanvasAppearance, type CanvasSurfaceTone } from "../hooks/use-canvas-appearance";
import { makeMenuResourceHandler } from "./canvas-menu-resource";
import { CanvasEmptyState } from "./canvas-empty-state";

/** 画布底色阶 → 主题化底色 class（定义在 app/theme-packs.css）。 */
const CANVAS_TONE_CLASS: Record<CanvasSurfaceTone, string> = {
  default: "",
  soft: "canvas-tone-soft",
  warm: "canvas-tone-warm",
  deep: "canvas-tone-deep",
  slate: "canvas-tone-slate",
};

/** 「工作流」视图的画布面：舞台、空态、工具栏、详情浮层与右键菜单。 */
export function CanvasWorkflowSurface(props: Record<string, any> & { onStageBackgroundClick: (event: React.MouseEvent<HTMLElement>) => void }) {
  const {
    onStageBackgroundClick, marqueeDraft, selectedNodeIds, startMarquee, dragDraft, multiDragDraft, resizeDraft, panDraft,
    remotePresences, workflow, setLeftOpen, setMobileLeftOpen, setWorkspaceView, assetLibrary, selectedNodeId, focusAgentOnNode, worldbook,
    arrangeSelectedNodes, groupSelectedNodes, batchConnectSelectedNodes, sendSelectionToChat, setBanner, modelCatalog, currentModel, handleSwitchModel,
    canvasViewportRef, canvasRootRef, canvasGridRef, moveToolActive, canvasZoom, canvasPan, canvasZoomRef, canvasPanRef,
    nodeMap, selectedEdgeId, visibleNodes, highlightedNodeIds, connectionDraft, displayedConnectionPreview, selectedNode, composerNodeId, referencePickNodeIdRef, editingTextNodeId, menuOpen,
    menuAnchorNodeId, menuPosition, quickConnect, quickConnectOptions, handleCanvasDoubleClick, handleCanvasContextMenu, startCanvasPan, handleCanvasDrop,
    selectEdge, selectNode, openMenu, openDirectorDesk, downloadTextNode, handlePortClick,
    handlePortPointerDown, beginEdgeReconnect, startNodeDrag, startGroupDrag, startNodeResize, handleTryAction, handleTitleRename, handleNodeContentChange,
    endInlineTextEdit, expandInlineTextEdit, beginInlineTextEdit,
    setWorkflowSynced, setMenuOpen, setSelectedNodeId, setComposerNodeId, setEditingTextNodeId, setRichTextReturnMode, setRichTextNodeId, adaptMediaNodeBox,
    setDetailNodeId, setPanelNodeId, handleComposerPromptCommit, handleComposerSettingsCommit, applyComposerSubmission, removeComposerReference, addComposerReference, addComposerReferenceFromAsset,
    studioSessionId, ensureStudioSession,
    insertNode, duplicateNode, duplicateNodes, setQuickConnect, quickConnectOpenedAtRef, setConnectionDraft, setConnectionPreview, setContextMenu, handleQuickConnectPick, isLegalConnectionTarget,
    isCanvasEmpty, canvasMiniMapOpen, zoomMenuOpen, canvasPanel, hideEdges, gridSnap, zoomInputValue, miniMapWidth, miniMapHeight, miniMapProjection, miniMapSvgRef,
    miniMapMaskRef, miniMapDraggingRef, statusLine, showStatusLine, bannerAction, organizeCanvas, organizeConfirm, restoreOrganizedLayout, dismissOrganizeConfirm, changeCanvasZoom, commitZoomInput, setZoomInputValue, fitCanvas, setZoomPreset,
    undoCanvasOp, redoCanvasOp, canvasUndoStack, canvasRedoStack, handleMiniMapPointerDown, handleMiniMapPointerMove, handleMiniMapPointerUp, richTextNode, closeRichTextEdit,
    detailNode, panelNode, scrollNodesIntoView, handleDirectorRouteChange, contextMenu, openToolbarMenu, toCanvasPoint,
    setCanvasMiniMapOpen, setZoomMenuOpen, setHideEdges, setGridSnap, setMoveToolActive, setCanvasPanel,
    handleContextAction, deleteSelection, deleteEdgeById, stageVisibleNodes, stageVisibleEdges, stageDisplayedEdges, handleGroupAction,
    locateNode,
  } = props;
  const [tasksOpen, setTasksOpen] = useState(false);
  // Stage props 稳定化：内联闭包会让 CanvasStage 的 memo 失效（banner/Agent 流式更新本不该重渲画布）。
  // 双击文本进入行内编辑；其他节点把当前指令交给 Agent，不再打开旧详情抽屉。
  const handleStageFocusAgent = useCallback((nodeId: string) => {
    focusAgentOnNode(nodeId as WorkflowNodeId, false);
  }, [focusAgentOnNode]);
  // 节点业务任务提交（smart-clip/director 任务条）：复用会话 run/Wait 传输面，
  // taskScope 携带节点业务域标记；不再预填全局 Agent 聊天输入。
  const handleStageNodeTaskSubmit = useCallback(async (request: NodeTaskRequest) => {
    const sessionId = studioSessionId ?? (await ensureStudioSession());
    return submitNodeTask(sessionId, request, workspaceSnapshotPayload(workflow, request.nodeId, worldbook));
  }, [studioSessionId, ensureStudioSession, workflow, worldbook]);
  const handleStagePointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => { startMarquee(e, e.shiftKey); startCanvasPan(e); }, [startCanvasPan, startMarquee]);
  // 空白处右键既可能只是「按下即松开」（弹菜单），也可能已经拖过画布（不弹菜单）。
  // panMovedRef 由 startCanvasPan 在每次平移起手时复位，故此处读到的就是本次手势的结果；
  // 节点上的右键不读它，行为不变。preventDefault 始终执行，避免右键拖动弹系统菜单。
  const handleStageContextMenu = useCallback((event: React.MouseEvent<HTMLElement>) => {
    event.preventDefault();
    const isBlank = isBlankCanvasEvent(event);
    if (!shouldOpenCanvasContextMenu(isBlank, Boolean(props.panMovedRef?.current))) return;
    handleCanvasContextMenu(event);
  }, [handleCanvasContextMenu, props.panMovedRef]);
  // 双击唤出创建菜单走 selection 层 handleCanvasDoubleClick（与工具栏同一 openMenu 命令源）；
  // 此处只补浮层穿透——Portal 面板的事件会冒泡进视口 React 树，不能判成空白双击。
  const handleOpenAssets = () => { setLeftOpen(true); if (window.matchMedia("(max-width: 1023px)").matches) setMobileLeftOpen(true); };
  const handleStageInlineContentChange = useCallback((nodeId: Parameters<typeof handleNodeContentChange>[0], document: Parameters<typeof createTextNodeContent>[0]) => handleNodeContentChange(nodeId, createTextNodeContent(document)), [handleNodeContentChange]);
  const handleStageExpandTextEditor = useCallback((nodeId: Parameters<typeof markTextEditOpened>[1]) => {
    setWorkflowSynced((current: WorkflowDocument) => markTextEditOpened(current, nodeId));
    setRichTextReturnMode("inline"); setEditingTextNodeId(nodeId); setComposerNodeId(null); setRichTextNodeId(nodeId);
  }, [setComposerNodeId, setEditingTextNodeId, setRichTextNodeId, setRichTextReturnMode, setWorkflowSynced]);
  const handleStageComposerClose = useCallback(() => setComposerNodeId(null), [setComposerNodeId]);
  const handleStageMenuResource = useMemo(() => makeMenuResourceHandler({ selectedNodeId, setBanner, setMenuOpen, setCanvasPanel }), [selectedNodeId, setBanner, setMenuOpen, setCanvasPanel]);
  const { stageMarqueeRect, stageGroups, stageGetNodeTitle, handleCloseMenu, handleCloseQuickConnect, stageDragExemptIds } = useStageStabilizedProps({ workflow, canvasViewportRef, marqueeDraft, dragDraft, multiDragDraft, resizeDraft, setMenuOpen, setQuickConnect, quickConnectOpenedAtRef, setConnectionDraft, setConnectionPreview, setBanner });
  // I3 模式状态机：viewport 光标 class + 模式 class（reference-pick/alt-copy/focus）统一在此收口。
  // 专注模式（Y11c-2 K8）：选中节点进专注，取景复用 fitCanvas([id])，其余节点变暗由 CSS 承担。
  const focus = useCanvasFocus({
    fitCanvas,
    selectedNodeId: (selectedNodeId as WorkflowNodeId | null),
    selectedNodeIds: selectedNodeIds as ReadonlySet<WorkflowNodeId>,
  });
  // 专注集合过滤掉已被删除的节点；只剩 1 个时专注条显示标题，多选时显示数量。
  const focusedIds = focus.focusNodeIds.filter((id) => workflow.nodes.some((node: { id: string }) => node.id === id));
  const focusTarget = focusedIds.length === 1 ? focusedIds[0] : null;
  const focusActive = focusedIds.length > 0;
  const { cursorClassName: canvasCursorClass, modeClassName: canvasModeClass } = useCanvasModes({ moveToolActive, panDraft, dragDraft, multiDragDraft, focus: focusActive });
  const { multiSelectProps } = useSelectionMediaActions({ projectId: workflow.projectId, selectedNodeIds, visibleNodes, setBanner, arrangeSelectedNodes, duplicateNode, duplicateNodes, groupSelectedNodes, batchConnectSelectedNodes, sendSelectionToChat, workflow, applyComposerSubmission });
  // 画布外观（canvas.best 对齐）：主题 + 网格样式，localStorage 持久化。
  const { appearance, setAppearance } = useCanvasAppearance();
  return (
    <div className="absolute inset-0">
      <CollabPresenceLayer presences={remotePresences} canvasZoom={canvasZoom} canvasPan={canvasPan} />
      <CanvasStage
        viewportRef={canvasViewportRef}
        marqueeRect={stageMarqueeRect}
        selectedNodeIds={selectedNodeIds}
        rootRef={canvasRootRef}
        gridRef={canvasGridRef}
        viewportClassName={`absolute inset-0 overflow-hidden overscroll-contain bg-surface-canvas touch-none ${canvasCursorClass}${canvasModeClass ? ` ${canvasModeClass}` : ""}${CANVAS_TONE_CLASS[appearance.surfaceTone] ? ` ${CANVAS_TONE_CLASS[appearance.surfaceTone]}` : ""}`}
        canvasZoom={canvasZoom}
        canvasPan={canvasPan}
        canvasZoomRef={canvasZoomRef}
        canvasPanRef={canvasPanRef}
        onGroupFrameDragStart={startGroupDrag}
        onGroupAction={handleGroupAction}
        gridStyle={appearance.grid}
        displayedEdges={stageDisplayedEdges}
        referenceEdges={stageVisibleEdges}
        projectId={workflow.projectId}
        nodeMap={nodeMap}
        selectedEdgeId={selectedEdgeId}
        selectedNodeId={selectedNodeId}
        visibleNodes={stageVisibleNodes}
        highlightedNodeIds={highlightedNodeIds}
        connectionDraft={connectionDraft}
        connectionPreview={displayedConnectionPreview}
        dragDraft={dragDraft} multiDragDraft={multiDragDraft}
        selectedNode={selectedNode}
        composerNodeId={composerNodeId}
        referencePickNodeIdRef={referencePickNodeIdRef}
        editingTextNodeId={editingTextNodeId}
        modelCatalog={modelCatalog}
        currentModel={currentModel}
        menuOpen={menuOpen}
        menuAnchorLabel={menuAnchorNodeId ? getNodeTitle(workflow, menuAnchorNodeId) : null}
        menuPosition={menuPosition}
        quickConnect={quickConnect}
        quickConnectOptions={quickConnectOptions}
        groups={stageGroups}
        {...multiSelectProps}
        onBackgroundClick={onStageBackgroundClick}
        onDoubleClick={(event: React.MouseEvent<HTMLElement>) => { if (!isCanvasFloatingOverlayTarget(event.target)) handleCanvasDoubleClick(event); }}
        onContextMenu={handleStageContextMenu}
        onPointerDown={handleStagePointerDown}
        onDrop={handleCanvasDrop}
        onSelectEdge={selectEdge}
        onSelectNode={selectNode}
        onFocusAgent={handleStageFocusAgent}
        onOpenDirector={openDirectorDesk}
        onDownloadText={downloadTextNode}
        onPortClick={handlePortClick}
        onPortPointerDown={handlePortPointerDown}
        onDragStart={startNodeDrag}
        onResizeStart={startNodeResize}
        onTryAction={handleTryAction}
        onTitleRename={handleTitleRename}
        onInlineContentChange={handleStageInlineContentChange}
        onCloseInlineEdit={endInlineTextEdit}
        onExpandInlineEdit={expandInlineTextEdit}
        onComposerClose={handleStageComposerClose}
        onOpenTextEditor={beginInlineTextEdit}
        onExpandTextEditor={handleStageExpandTextEditor}
        onPromptCommit={handleComposerPromptCommit} onSettingsCommit={handleComposerSettingsCommit}
        onSubmitNodeTask={handleStageNodeTaskSubmit}
        onSwitchModel={handleSwitchModel}
        onRemoveComposerReference={removeComposerReference}
        onAddComposerReference={addComposerReference}
        onAddComposerReferenceFromAsset={addComposerReferenceFromAsset}
        assetLibrary={assetLibrary}
        onComposerSubmission={applyComposerSubmission}
        onCloseMenu={handleCloseMenu}
        onPickMenu={insertNode}
        onPickMenuResource={handleStageMenuResource}
        getNodeTitle={stageGetNodeTitle}
        onCloseQuickConnect={handleCloseQuickConnect}
        onPickQuickConnect={handleQuickConnectPick}
        isLegalConnectionTarget={isLegalConnectionTarget}
        onMediaDimensions={adaptMediaNodeBox}
        dragExemptNodeIds={stageDragExemptIds}
      />
      {focusActive ? <CanvasFocusBar title={focusTarget ? getNodeTitle(workflow, focusTarget) : ""} count={focusedIds.length} onExit={focus.exitFocus} /> : null}
      {isCanvasEmpty && !menuOpen ? (
        // 空态引导是全屏浮层：外壳 pointer-events-none 让双击/右键穿透到视口
        // （空白双击唤出创建菜单、画布右键三态都依赖它），内部 CTA 自带 pointer-events-auto。
        <div className="pointer-events-none absolute inset-0"><CanvasEmptyState canCreateNodes={!props.launch?.readOnly} onOpenMenu={openToolbarMenu} onEmptyTemplate={props.onEmptyTemplate} onImportWorkflow={props.launch?.readOnly ? undefined : props.importWorkflow} /></div>
      ) : null}
      <CanvasToolbar
        visibleNodes={stageVisibleNodes}
        selectedNodeId={selectedNodeId}
        miniMapOpen={canvasMiniMapOpen && !isCanvasEmpty}
        zoomMenuOpen={zoomMenuOpen}
        panel={canvasPanel}
        hideEdges={hideEdges}
        gridSnap={gridSnap}
        moveToolActive={moveToolActive}
        zoom={canvasZoom}
        zoomInputValue={zoomInputValue}
        onZoomStep={(d) => changeCanvasZoom(d * 0.2)} onFitCanvas={() => fitCanvas()}
        miniMapWidth={miniMapWidth}
        miniMapHeight={miniMapHeight}
        projection={miniMapProjection}
        miniMapSvgRef={miniMapSvgRef}
        miniMapMaskRef={miniMapMaskRef}
        miniMapDraggingRef={miniMapDraggingRef}
        statusLine={statusLine}
        showStatusLine={showStatusLine}
        bannerAction={bannerAction}
        onOrganize={organizeCanvas} organizeConfirm={{ open: Boolean(organizeConfirm), onRestore: restoreOrganizedLayout, onKeep: dismissOrganizeConfirm }}
        onToggleMiniMap={() => { setCanvasMiniMapOpen((current: boolean) => !current); setZoomMenuOpen(false); }}
        onToggleHideEdges={() => setHideEdges((current: boolean) => !current)}
        onToggleGridSnap={() => setGridSnap((current: boolean) => !current)}
        onToggleZoomMenu={() => { setZoomMenuOpen((current: boolean) => !current); setCanvasMiniMapOpen(false); }}
        onZoomInputChange={setZoomInputValue}
        onCommitZoomInput={commitZoomInput}
        onZoomIn={() => changeCanvasZoom(CANVAS_ZOOM_STEP)}
        onZoomOut={() => changeCanvasZoom(-CANVAS_ZOOM_STEP)}
        onFit={() => fitCanvas()} onSetZoomPreset={setZoomPreset}
        onOpenAdd={openToolbarMenu}
        onToggleMoveTool={() => setMoveToolActive((current: boolean) => !current)}
        onOpenAssets={handleOpenAssets}
        onOpenPanel={(nextPanel) => setCanvasPanel((current: null | "shortcuts" | "history") => current === nextPanel ? null : nextPanel)}
        onShowTutorial={() => setBanner("教程：双击画布添加节点，按 Space 拖动画布，Ctrl+滚轮缩放。")}
        onClosePanel={() => setCanvasPanel(null)}
        onUndo={undoCanvasOp}
        onRedo={redoCanvasOp}
        canUndo={canvasUndoStack.length > 0}
        canRedo={canvasRedoStack.length > 0}
        hasSelection={selectedNodeIds.size > 0 || Boolean(selectedEdgeId)}
        onDeleteSelected={() => { deleteSelection(); }}
        appearance={appearance} onAppearanceChange={setAppearance}
        onMiniMapPointerDown={handleMiniMapPointerDown}
        onMiniMapPointerMove={handleMiniMapPointerMove} onMiniMapPointerUp={handleMiniMapPointerUp}
        workflow={workflow}
        tasksOpen={tasksOpen}
        onTasksOpenChange={setTasksOpen}
        onLocateNode={(nodeId) => { setTasksOpen(false); locateNode(nodeId); }}
        focusActive={focusActive}
        canFocus={Boolean(selectedNodeId) || selectedNodeIds.size > 0}
        onToggleFocus={() => { if (focusActive) focus.exitFocus(); else focus.enterFocus(); }}
      />
      <CanvasDetailOverlays
        workflow={workflow}
        detailNode={detailNode}
        richTextNode={richTextNode}
        panelNode={panelNode}
        shotQueue={props.shotQueue}
        worldbook={worldbook}
        onCloseDetail={() => setDetailNodeId(null)}
        onClosePanel={() => setPanelNodeId(null)}
        onNodeContentChange={handleNodeContentChange}
        onLocateDetailNode={(nodeId) => { setSelectedNodeId(nodeId); scrollNodesIntoView(workflow, [nodeId]); }}
        onDirectorRouteChange={handleDirectorRouteChange}
        onOpenDirectorDesk={openDirectorDesk}
        onOpenEditor={() => { setDetailNodeId(null); setWorkspaceView("editing"); }}
        onCloseRichText={closeRichTextEdit}
      />
      <CanvasContextMenuLayer
        contextMenu={contextMenu}
        canUndo={canvasUndoStack.length > 0}
        canRedo={canvasRedoStack.length > 0}
        onUndo={undoCanvasOp}
        onRedo={redoCanvasOp}
        onAdd={(x, y) => openMenu(null, toCanvasPoint(x, y))}
        onUpload={() => window.dispatchEvent(new CustomEvent("zhiying:canvas-upload-media", { detail: { createIfMissing: true } }))}
        onOpenAssets={handleOpenAssets}
        onDeleteEdge={(edgeId: string) => { deleteEdgeById(edgeId as WorkflowEdgeId); }}
        onReconnectEdge={props.launch?.readOnly ? undefined : (edgeId: string) => beginEdgeReconnect(edgeId as WorkflowEdgeId)}
        onContextAction={(action: string, nodeId: string | null) => action === "open-director" && nodeId ? openDirectorDesk(nodeId as WorkflowNodeId) : handleContextAction(action, nodeId)}
        onClose={() => setContextMenu(null)}
        nodeLocked={(nodeId: string) => workflow.nodes.some((node: { id: string; locked?: boolean }) => node.id === nodeId && node.locked)}
        nodeKind={(nodeId: string) => workflow.nodes.find((node: { id: string; kind?: string }) => node.id === nodeId)?.kind}
        resolveNode={(nodeId: string) => workflow.nodes.find((node: { id: string }) => node.id === nodeId)}
      />
    </div>
  );
}

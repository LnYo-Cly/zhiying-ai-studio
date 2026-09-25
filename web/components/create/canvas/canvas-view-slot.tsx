"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createTextNodeContent, markTextEditOpened, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { AgentPanelPrefill } from "@/components/agent/agent-panel-types";
import { CanvasDetailOverlays } from "./canvas-detail-overlays";
import { WorldbookEditor } from "@/components/worldbook/worldbook-panel";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import { CanvasCommandBar } from "./canvas-command-bar";
import { CanvasToolbar } from "./canvas-toolbar";
import { CanvasStage } from "./canvas-stage";
import { CollabPresenceLayer } from "./collab-presence-layer";
import { getNodeTitle } from "./director-desk-utils";
import { CANVAS_ZOOM_STEP } from "./canvas-types";
import { useStageStabilizedProps } from "./use-stage-stabilized-props";
import { useCanvasModes } from "./use-canvas-modes";
import { useSelectionMediaActions } from "./use-selection-media-actions";
import { CanvasContextMenuLayer } from "./canvas-context-menu-layer";
import { EditingSurfaceSlot, useTimelineOpenEvent } from "./editing-surface-slot";
import { useCanvasAppearance } from "../hooks/use-canvas-appearance";
import { makeMenuResourceHandler } from "./canvas-menu-resource";
import { CanvasEmptyState } from "./canvas-empty-state";
import { StoryboardView } from "./storyboard-view";
import { useStoryboardActions } from "./storyboard-actions";
import { CanvasViewSurface } from "./canvas-view-surface";
import { CanvasNodeSearch } from "./canvas-node-search";
import { attachRefTargets, uploadCommandBarDraft } from "./command-bar-refs";

// 画布插槽：工作流/故事板/剪辑/世界书四视图 + stage 派生回调。
// 从 workspace-view 拆出以满足规模上限；shell 装配（rail/面板/header）留在主文件。
export function CanvasViewSlot(props: Record<string, any> & { onEmptyTemplate?: (flow: string) => void }) {
  const {
    workspaceView, setWorkspaceView, setMobileAgentOpen, setAgentOpen, marqueeDraft, selectedNodeIds, startMarquee, dragDraft, multiDragDraft, resizeDraft, panDraft,
    workflow, assetLibrary, selectedNodeId, handleAgentSubmit,
    locateNode, focusAgentOnNode, worldbook, createWorldbookEntry,
    arrangeSelectedNodes, groupSelectedNodes, sendSelectionToChat, setBanner,
    modelCatalog, currentModel, handleSwitchModel,
    canvasViewportRef, canvasRootRef, canvasPatternRef, canvasDotRef,
    moveToolActive, canvasZoom, canvasPan, canvasZoomRef, canvasPanRef, canvasGridSize, canvasDotRadius,
    nodeMap, selectedEdgeId, visibleNodes, highlightedNodeIds, connectionDraft, displayedConnectionPreview, selectedNode, composerNodeId, editingTextNodeId, menuOpen,
    menuAnchorNodeId, menuPosition, quickConnect, quickConnectOptions, onStageBackgroundClick, handleCanvasDoubleClick, handleCanvasContextMenu, startCanvasPan, handleCanvasDrop,
    selectEdge, selectNode, openMenu, openDirectorDesk, downloadTextNode, handlePortClick,
    handlePortPointerDown, beginEdgeReconnect, startNodeDrag, startGroupDrag, startNodeResize, handleTryAction, handleTitleRename, handleNodeContentChange,
    endInlineTextEdit, expandInlineTextEdit, beginInlineTextEdit,
    setWorkflow, setMenuOpen, setSelectedNodeId, setComposerNodeId, setEditingTextNodeId, setRichTextReturnMode, setRichTextNodeId, adaptMediaNodeBox,
    setDetailNodeId, handleComposerPromptCommit, applyComposerSubmission, removeComposerReference, addComposerReference, addComposerReferenceFromAsset, setAgentPrefill,
    insertNode, duplicateNode, duplicateNodes, setQuickConnect, setConnectionDraft, setConnectionPreview, setContextMenu, handleQuickConnectPick, isLegalConnectionTarget,
    isCanvasEmpty, canvasMiniMapOpen, zoomMenuOpen, hideEdges, gridSnap, zoomInputValue, miniMapWidth, miniMapHeight, miniMapProjection, miniMapSvgRef,
    miniMapMaskRef, miniMapDraggingRef, statusLine, showStatusLine, bannerAction, organizeCanvas, organizeConfirm, restoreOrganizedLayout, dismissOrganizeConfirm, changeCanvasZoom, commitZoomInput, setZoomInputValue, fitCanvas, setZoomPreset,
    undoCanvasOp, redoCanvasOp, canvasUndoStack, canvasRedoStack, handleMiniMapPointerDown, handleMiniMapPointerMove, handleMiniMapPointerUp, richTextNode, closeRichTextEdit,
    detailNode, scrollNodesIntoView, ensureComposerInView, handleDirectorRouteChange, contextMenu, openToolbarMenu,
    setCanvasMiniMapOpen, setZoomMenuOpen, setHideEdges, setGridSnap, setCanvasPanel, selectedWorldbookEntry, setWorldbook, updateWorldbookEntry, deleteWorldbookEntry,
    handleContextAction, deleteSelection,
    remotePresences, stageVisibleNodes, stageVisibleEdges, stageDisplayedEdges, handleGroupAction, agentMentionItems,
  } = props;
  const handleStageFocusAgent = useCallback((nodeId: string) => {
    focusAgentOnNode(nodeId as WorkflowNodeId, false);
  }, [focusAgentOnNode]);
  const handleStageInstructionSubmit = useCallback((nodeId: WorkflowNodeId, prompt: string) => {
    focusAgentOnNode(nodeId, false, { follow: false });
    setAgentPrefill((current: AgentPanelPrefill | null) => ({
      token: (current?.token ?? 0) + 1,
      text: prompt,
      attachments: [{ kind: "node", nodeId }],
    }));
  }, [focusAgentOnNode, setAgentPrefill]);
  const { onAddToChat: handleStoryboardAddToChat, onOpenDetails: handleStoryboardOpenDetails } = useStoryboardActions({
    focusAgentOnNode, locateNode, setAgentPrefill, setDetailNodeId, setBanner,
  });
  const handleStagePointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => { startMarquee(e, e.shiftKey); startCanvasPan(e); }, [startCanvasPan, startMarquee]);
  const handleStageInlineContentChange = useCallback((nodeId: Parameters<typeof handleNodeContentChange>[0], document: Parameters<typeof createTextNodeContent>[0]) => handleNodeContentChange(nodeId, createTextNodeContent(document)), [handleNodeContentChange]);
  const handleStageExpandTextEditor = useCallback((nodeId: Parameters<typeof markTextEditOpened>[1]) => {
    setWorkflow((current: WorkflowDocument) => markTextEditOpened(current, nodeId));
    setRichTextReturnMode("inline"); setEditingTextNodeId(nodeId); setComposerNodeId(null); setRichTextNodeId(nodeId);
  }, [setComposerNodeId, setEditingTextNodeId, setRichTextNodeId, setRichTextReturnMode, setWorkflow]);
  const handleStageComposerClose = useCallback(() => setComposerNodeId(null), [setComposerNodeId]);
  const handleStageMenuResource = useMemo(() => makeMenuResourceHandler({ selectedNodeId, setBanner, setMenuOpen, setCanvasPanel }), [selectedNodeId, setBanner, setMenuOpen, setCanvasPanel]);
  const { stageMarqueeRect, stageGroups, stageGetNodeTitle, handleCloseMenu, handleCloseQuickConnect, stageDragExemptIds } = useStageStabilizedProps({ workflow, canvasViewportRef, marqueeDraft, dragDraft, multiDragDraft, resizeDraft, setMenuOpen, setQuickConnect, setConnectionDraft, setConnectionPreview, setBanner });
  const { cursorClassName: canvasCursorClass, modeClassName: canvasModeClass } = useCanvasModes({ moveToolActive, panDraft, dragDraft, multiDragDraft });
  const { multiSelectProps } = useSelectionMediaActions({ projectId: workflow.projectId, selectedNodeIds, visibleNodes, setBanner, arrangeSelectedNodes, duplicateNode, duplicateNodes, groupSelectedNodes, sendSelectionToChat, workflow, applyComposerSubmission });
  const { appearance, setAppearance } = useCanvasAppearance();
  // 成片节点卡双击 → 剪辑页签（surface 同一事件里激活对应时间线）。
  useTimelineOpenEvent(useCallback(() => setWorkspaceView("editing"), [setWorkspaceView]));

  // G5：搜索 Enter 的瞬态高亮——本地叠加在 Agent 高亮集上（不动 use-agent-workspace），定时消退。
  const [searchHighlightIds, setSearchHighlightIds] = useState<Set<WorkflowNodeId>>(() => new Set());
  const searchHighlightTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(searchHighlightTimer.current), []);
  const mergedHighlightedNodeIds = useMemo(
    () => (searchHighlightIds.size ? new Set<WorkflowNodeId>([...highlightedNodeIds, ...searchHighlightIds]) : highlightedNodeIds),
    [highlightedNodeIds, searchHighlightIds],
  );
  const handleSearchLocate = useCallback((nodeId: WorkflowNodeId) => {
    locateNode(nodeId);
    window.clearTimeout(searchHighlightTimer.current);
    setSearchHighlightIds(new Set([nodeId]));
    searchHighlightTimer.current = window.setTimeout(() => setSearchHighlightIds(new Set()), 1600);
  }, [locateNode]);
  // G1：命令条 @ 引用项 = Agent mention 集 + 节点/资产结构化附件标注。
  const commandBarRefItems = useMemo(() => attachRefTargets(agentMentionItems ?? [], {
    nodeIds: nodeMap,
    assetIds: new Set((assetLibrary.referenceImages ?? []).map((asset: { id: string }) => asset.id)),
  }), [agentMentionItems, nodeMap, assetLibrary]);
  const canUploadDraft = Boolean(workflow.projectId && workflow.projectId !== "local-canvas");
  return (
    <CanvasViewSurface
      view={workspaceView}
      workflow={(
        <div className="absolute inset-0">
          <CollabPresenceLayer presences={remotePresences} canvasZoom={canvasZoom} canvasPan={canvasPan} />
          <CanvasStage
            viewportRef={canvasViewportRef}
            marqueeRect={stageMarqueeRect}
            selectedNodeIds={selectedNodeIds}
            rootRef={canvasRootRef}
            patternRef={canvasPatternRef}
            dotRef={canvasDotRef}
            viewportClassName={`absolute inset-0 overflow-hidden overscroll-contain bg-surface-canvas touch-none ${canvasCursorClass}${canvasModeClass ? ` ${canvasModeClass}` : ""}`}
            canvasZoom={canvasZoom}
            canvasPan={canvasPan}
            canvasZoomRef={canvasZoomRef}
            canvasPanRef={canvasPanRef}
            onGroupFrameDragStart={startGroupDrag}
            onGroupAction={handleGroupAction}
            canvasGridSize={canvasGridSize} canvasDotRadius={canvasDotRadius} gridStyle={appearance.grid}
            displayedEdges={stageDisplayedEdges}
            referenceEdges={stageVisibleEdges}
            projectId={workflow.projectId}
            nodeMap={nodeMap}
            selectedEdgeId={selectedEdgeId}
            selectedNodeId={selectedNodeId}
            visibleNodes={stageVisibleNodes}
            highlightedNodeIds={mergedHighlightedNodeIds}
            connectionDraft={connectionDraft}
            connectionPreview={displayedConnectionPreview}
            dragDraft={dragDraft} multiDragDraft={multiDragDraft}
            selectedNode={selectedNode}
            composerNodeId={composerNodeId}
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
            onDoubleClick={handleCanvasDoubleClick}
            onContextMenu={handleCanvasContextMenu}
            onPointerDown={handleStagePointerDown}
            onDrop={handleCanvasDrop}
            onSelectEdge={selectEdge}
            onDeleteEdge={(edgeId) => { selectEdge(edgeId); deleteSelection(); }}
            onReconnectEdge={props.launch?.readOnly ? undefined : beginEdgeReconnect}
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
            onPromptCommit={handleComposerPromptCommit}
            onInstructionSubmit={handleStageInstructionSubmit}
            onNodeContentChange={handleNodeContentChange}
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
            onEnsureComposerInView={ensureComposerInView}
            onMediaDimensions={adaptMediaNodeBox}
            dragExemptNodeIds={stageDragExemptIds}
          />{isCanvasEmpty && !menuOpen ? <CanvasEmptyState canCreateNodes={!props.launch?.readOnly} onOpenMenu={openToolbarMenu} onEmptyTemplate={props.onEmptyTemplate} /> : null}
          <CanvasToolbar
            visibleNodes={stageVisibleNodes}
            selectedNodeId={selectedNodeId}
            miniMapOpen={canvasMiniMapOpen}
            zoomMenuOpen={zoomMenuOpen}
            hideEdges={hideEdges}
            gridSnap={gridSnap}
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
            onToggleHideEdges={() => setHideEdges((current: boolean) => { const next = !current; setBanner(next ? "已隐藏节点连线。" : "已显示节点连线。"); return next; })}
            onToggleGridSnap={() => setGridSnap((current: boolean) => { const next = !current; setBanner(next ? "已开启网格吸附，拖动节点时将按 16px 对齐。" : "已关闭网格吸附。"); return next; })}
            onToggleZoomMenu={() => { setZoomMenuOpen((current: boolean) => !current); setCanvasMiniMapOpen(false); }}
            onZoomInputChange={setZoomInputValue}
            onCommitZoomInput={commitZoomInput}
            onZoomIn={() => changeCanvasZoom(CANVAS_ZOOM_STEP)}
            onZoomOut={() => changeCanvasZoom(-CANVAS_ZOOM_STEP)}
            onFit={() => fitCanvas()} onSetZoomPreset={setZoomPreset}
            onRedo={redoCanvasOp}
            appearance={appearance} onAppearanceChange={setAppearance}
            onMiniMapPointerDown={handleMiniMapPointerDown}
            onMiniMapPointerMove={handleMiniMapPointerMove} onMiniMapPointerUp={handleMiniMapPointerUp}
          />
          {/* LibTV 命令条：画布主输入面——提交即派发 Agent 并展开右缘浮层展示进度。 */}
          <CanvasCommandBar
            onOpenAdd={openToolbarMenu}
            hasSelection={selectedNodeIds.size > 0 || Boolean(selectedEdgeId)}
            onDeleteSelected={() => { deleteSelection(); }}
            refItems={commandBarRefItems}
            models={modelCatalog}
            currentModel={currentModel}
            onSwitchModel={handleSwitchModel}
            onUploadDraft={canUploadDraft ? (file: File) => uploadCommandBarDraft(workflow.projectId, file) : undefined}
            onSubmit={(text, attachments) => {
              if (window.matchMedia("(max-width: 1023px)").matches) setMobileAgentOpen(true); else setAgentOpen(true);
              handleAgentSubmit(text, attachments);
            }}
          />
          <CanvasDetailOverlays
            workflow={workflow}
            detailNode={detailNode}
            richTextNode={richTextNode}
            shotQueue={props.shotQueue}
            worldbook={worldbook}
            onCloseDetail={() => setDetailNodeId(null)}
            onNodeContentChange={handleNodeContentChange}
            onLocateDetailNode={(nodeId) => { setSelectedNodeId(nodeId); scrollNodesIntoView(workflow, [nodeId]); }}
            onDirectorRouteChange={handleDirectorRouteChange}
            onOpenDirectorDesk={openDirectorDesk}
            onOpenEditor={() => { setDetailNodeId(null); setWorkspaceView("editing"); }}
            onCloseRichText={closeRichTextEdit}
          />
          {/* G5：Ctrl/Cmd+F 节点搜索浮层（仅 workflow 视图挂载，自挂快捷键；搜 stage 实际可见节点——折叠组成员不可定位）。 */}
          <CanvasNodeSearch nodes={stageVisibleNodes} onLocate={handleSearchLocate} />
          <CanvasContextMenuLayer
            contextMenu={contextMenu}
            canUndo={canvasUndoStack.length > 0}
            canRedo={canvasRedoStack.length > 0}
            onUndo={undoCanvasOp}
            onRedo={redoCanvasOp}
            onAdd={(x, y) => openMenu(null, props.toCanvasPoint(x, y))}
            onUpload={() => window.dispatchEvent(new CustomEvent("zhiying:canvas-upload-media", { detail: { createIfMissing: true } }))}
            onContextAction={handleContextAction}
            onClose={() => setContextMenu(null)}
            nodeLocked={(nodeId: string) => workflow.nodes.some((node: { id: string; locked?: boolean }) => node.id === nodeId && node.locked)}
          />
        </div>
      )}
      storyboard={<StoryboardView workflow={workflow} onAddToChat={handleStoryboardAddToChat} onOpenDetails={handleStoryboardOpenDetails} />}
      editing={(
        <EditingSurfaceSlot
          view={workspaceView}
          workflow={workflow}
          readOnly={props.launch?.readOnly}
          assetLibrary={assetLibrary}
          onNodeContentChange={handleNodeContentChange}
          setWorkflowSynced={props.setWorkflowSynced}
          pushCanvasSnapshot={props.pushCanvasSnapshot}
          onRenameNode={handleTitleRename}
          onDeleteNode={props.deleteNodeById}
          onLocateNode={locateNode}
          onOpenWorkflow={() => setWorkspaceView("workflow")}
          setBanner={setBanner}
        />
      )}
      worldbook={<WorldbookEditor document={worldbook} entry={selectedWorldbookEntry} onDocumentChange={(patch) => setWorldbook((current: WorldbookDocument) => ({ ...current, ...patch, updatedAt: new Date().toISOString() }))} onEntryChange={updateWorldbookEntry} onDelete={deleteWorldbookEntry} onCreate={createWorldbookEntry} />}
    />
  );
}

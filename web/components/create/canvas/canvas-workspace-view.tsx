"use client";
import { useCallback, useMemo, useState } from "react";
import { createTextNodeContent, markTextEditOpened, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { AgentPanelPrefill } from "@/components/agent/agent-panel-types";
import { CanvasDetailOverlays } from "./canvas-detail-overlays";
import { WorkspaceShell } from "@/components/create/workspace-shell";
import { WorldbookEditor, WorldbookSidebar } from "@/components/worldbook/worldbook-panel";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import dynamic from "next/dynamic";
// 3D 导演台低频大件：打开时才加载。
const DirectorDeskHost = dynamic(() => import("./director-desk-host").then((m) => m.DirectorDeskHost), { ssr: false });
import { AssetboardPanel } from "./assetboard-panel";
import { AssetboardRail } from "./assetboard-rail";
import { CanvasToolbar } from "./canvas-toolbar";
import { CanvasStage } from "./canvas-stage";
import { CanvasLoadingOverlay, CanvasUnavailableOverlay } from "./canvas-state-overlays";
import { CollabPresenceLayer, CollabPresenceAvatars } from "./collab-presence-layer";
import { FollowPill } from "./follow-pill";
import { getNodeTitle } from "./director-desk-utils";
import { CANVAS_ZOOM_STEP, getPersistenceLabel } from "./canvas-types";
import { useStageStabilizedProps } from "./use-stage-stabilized-props";
import { useCanvasModes } from "./use-canvas-modes";
import { useSelectionMediaActions } from "./use-selection-media-actions";
import { CanvasMediaUploadHost } from "./canvas-media-upload-host";
import { useCollabPresenceSend } from "../hooks/use-collab-presence-send";
import { useCollabBring, useCollabFollow } from "../hooks/use-collab-follow";import { CanvasContextMenuLayer } from "./canvas-context-menu-layer";
import { EditingSurfaceSlot, useTimelineOpenEvent, dispatchTimelineDeliver } from "./editing-surface-slot";
import { AgentPanelSlot } from "./agent-panel-slot";
import { WorkspaceHistoryDialog } from "./workspace-history-dialog";
import { CanvasCommentsLayer } from "./canvas-comments-layer";
import { useCommentMode } from "../hooks/use-comment-mode";
import { useCanvasAppearance } from "../hooks/use-canvas-appearance";
import { makeMenuResourceHandler } from "./canvas-menu-resource";
import { CanvasEmptyState } from "./canvas-empty-state";
import { StoryboardView } from "./storyboard-view";
import { useStoryboardActions } from "./storyboard-actions";
import { CanvasViewSurface } from "./canvas-view-surface";

export function CanvasWorkspaceView(props: Record<string, any> & { onEmptyTemplate?: (flow: string) => void }) {
  const {
    persistenceState, workspaceView, setWorkspaceView, mobileLeftOpen, setMobileLeftOpen, mobileAgentOpen, setMobileAgentOpen, marqueeDraft, selectedNodeIds, startMarquee, dragDraft, multiDragDraft, resizeDraft, panDraft,
    remotePresences, sendPresence, setCanvasPanPosition, setCanvasZoom, workflow, updateProjectTitle, leftOpen, agentOpen, setLeftOpen, setAgentOpen, exportWorkflow, clearCanvas, assetLibrary, selectedNodeId,
    locateNode, focusAgentOnNode, createNodeFromAsset, worldbook, worldbookSelectedId,
    worldbookQuery, worldbookKind, selectWorldbookEntry, setWorldbookQuery, setWorldbookKind, createWorldbookEntry,
    agentTargetTitle, followNodeId, setFollowNodeId, arrangeSelectedNodes, groupSelectedNodes, sendSelectionToChat, setBanner,
    modelCatalog, currentModel, handleSwitchModel,
    canvasViewportRef, canvasRootRef, canvasPatternRef, canvasDotRef,
    moveToolActive, canvasZoom, canvasPan, canvasZoomRef, canvasPanRef, canvasGridSize, canvasDotRadius,
    nodeMap, selectedEdgeId, visibleNodes, highlightedNodeIds, connectionDraft, displayedConnectionPreview, selectedNode, composerNodeId, editingTextNodeId, menuOpen,
    menuAnchorNodeId, menuPosition, quickConnect, quickConnectOptions, handleBackgroundClick, handleCanvasDoubleClick, handleCanvasContextMenu, startCanvasPan, handleCanvasDrop,
    selectEdge, selectNode, openMenu, openDirectorDesk, downloadTextNode, handlePortClick,
    handlePortPointerDown, beginEdgeReconnect, startNodeDrag, startGroupDrag, startNodeResize, handleTryAction, handleTitleRename, handleNodeContentChange,
    endInlineTextEdit, expandInlineTextEdit, beginInlineTextEdit,
    setWorkflow, setMenuOpen, setSelectedNodeId, setComposerNodeId, setEditingTextNodeId, setRichTextReturnMode, setRichTextNodeId, adaptMediaNodeBox,
    setDetailNodeId, handleComposerPromptCommit, applyComposerSubmission, removeComposerReference, addComposerReference, addComposerReferenceFromAsset, setAgentPrefill,
    insertNode, duplicateNode, duplicateNodes, setQuickConnect, setConnectionDraft, setConnectionPreview, setContextMenu, handleQuickConnectPick, isLegalConnectionTarget,
    isCanvasEmpty, canvasMiniMapOpen, zoomMenuOpen, canvasPanel, hideEdges, gridSnap, zoomInputValue, miniMapWidth, miniMapHeight, miniMapProjection, miniMapSvgRef,
    miniMapMaskRef, miniMapDraggingRef, statusLine, showStatusLine, bannerAction, organizeCanvas, organizeConfirm, restoreOrganizedLayout, dismissOrganizeConfirm, changeCanvasZoom, commitZoomInput, setZoomInputValue, fitCanvas, setZoomPreset,
    undoCanvasOp, redoCanvasOp, canvasUndoStack, canvasRedoStack, handleMiniMapPointerDown, handleMiniMapPointerMove, handleMiniMapPointerUp, richTextNode, closeRichTextEdit,
    detailNode, scrollNodesIntoView, ensureComposerInView, handleDirectorRouteChange, contextMenu, openToolbarMenu, toCanvasPoint,
    setCanvasMiniMapOpen, setZoomMenuOpen, setHideEdges, setGridSnap, setMoveToolActive, setCanvasPanel, selectedWorldbookEntry, setWorldbook, updateWorldbookEntry, deleteWorldbookEntry,
    handleContextAction, resolveWorkspaceConflict, deleteSelection, directorDesk, buildDirectorDeskContext, closeDirectorDesk, receiveDirectorDeskCaptures, receiveDirectorDeskProject,
    receiveDirectorDeskReferenceVideo, stageVisibleNodes, stageVisibleEdges, stageDisplayedEdges, handleGroupAction,
  } = props;
  // Stage props 稳定化：内联闭包会让 CanvasStage 的 memo 失效（banner/Agent 流式更新本不该重渲画布）。
  // 双击文本进入行内编辑；其他节点把当前指令交给 Agent，不再打开旧详情抽屉。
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
  // I3 模式状态机：viewport 光标 class + 模式 class（reference-pick/alt-copy；capture/focus 预留槽）统一在此收口。
  const { cursorClassName: canvasCursorClass, modeClassName: canvasModeClass } = useCanvasModes({ moveToolActive, panDraft, dragDraft, multiDragDraft });
  const { multiSelectProps } = useSelectionMediaActions({ projectId: workflow.projectId, selectedNodeIds, visibleNodes, setBanner, arrangeSelectedNodes, duplicateNode, duplicateNodes, groupSelectedNodes, sendSelectionToChat, workflow, applyComposerSubmission });

  // 协作 P1-4/P2：presence 发送（光标/选区/视口 camera——follow 的数据源）
  useCollabPresenceSend({ viewportRef: canvasViewportRef, sendPresence, toCanvasPoint, selectedNodeIds, camera: { x: canvasPan.x, y: canvasPan.y, zoom: canvasZoom } });
  const [followActorId, setFollowActorId] = useState(null as string | null);  const [historyOpen, setHistoryOpen] = useState(false);  const [leftTab, setLeftTab] = useState<"canvas" | "assets">("canvas");
  const { commentMode, setCommentMode, pendingAnchor, setPendingAnchor, onStageBackgroundClick } = useCommentMode(toCanvasPoint, (selectedNodeId as string | null) ?? null, handleBackgroundClick);
  // 画布外观（canvas.best 对齐）：主题 + 网格样式，localStorage 持久化。
  const { appearance, setAppearance } = useCanvasAppearance(); useCollabBring({ setFollowActorId, setBanner });
  const writeFollowCamera = useCallback((pan: { x: number; y: number }, zoom: number) => { canvasZoomRef.current = zoom; setCanvasPanPosition(pan); setCanvasZoom(zoom); }, [canvasZoomRef, setCanvasPanPosition, setCanvasZoom]);
  useCollabFollow({ presences: remotePresences, followActorId, setFollowActorId, writeCamera: writeFollowCamera });
  // 成片节点卡双击 → 剪辑页签（surface 同一事件里激活对应时间线）。
  useTimelineOpenEvent(useCallback(() => setWorkspaceView("editing"), [setWorkspaceView]));
  return (
    <main className="relative h-dvh overflow-hidden bg-surface-app text-ink">
      <CanvasMediaUploadHost applyLocalMediaFile={props.applyLocalMediaFile} createNodeFromFile={props.createNodeFromFile} setBanner={setBanner} />
      {persistenceState === "loading" ? <CanvasLoadingOverlay /> : null}
      {persistenceState === "unavailable" ? <CanvasUnavailableOverlay /> : null}

      <section className="absolute inset-0 z-10">
        <WorkspaceShell
          view={workspaceView}
          onViewChange={(nextView) => { setWorkspaceView(nextView); setMobileLeftOpen(false); setMobileAgentOpen(false); }}
          projectTitle={workflow.title}
          onProjectTitleChange={updateProjectTitle}
          leftOpen={leftOpen}
          agentOpen={agentOpen}
          onToggleLeft={() => { setLeftOpen((current: boolean) => !current); setMobileLeftOpen(false); }}
          onToggleAgent={() => {
            // <lg dock aside 不渲染，窄屏切移动 Sheet，桌面切 dock（否则 Bot 钮在移动端无反馈）。
            if (window.matchMedia("(max-width: 1023px)").matches) { setMobileAgentOpen((current: boolean) => !current); return; }
            setAgentOpen((current: boolean) => !current);
          }}
          mobileLeftOpen={mobileLeftOpen} mobileAgentOpen={mobileAgentOpen}
          onCloseMobileLeft={() => setMobileLeftOpen(false)} onCloseMobileAgent={() => setMobileAgentOpen(false)}
          persistenceLabel={getPersistenceLabel(persistenceState)} projectId={workflow.projectId}
          presenceAvatars={<CollabPresenceAvatars presences={remotePresences} followActorId={followActorId} onFollow={setFollowActorId} onBringEveryone={() => sendPresence({ cursor: null, selectedNodeIds, camera: { x: canvasPan.x, y: canvasPan.y, zoom: canvasZoom }, bring: Date.now() })} />}
          onExportWorkflow={exportWorkflow} onClearCanvas={clearCanvas} onOpenHistory={() => setHistoryOpen(true)} commentMode={commentMode} onToggleCommentMode={() => setCommentMode((v) => !v)}
          leftRail={<AssetboardRail view={workspaceView} onOpenTab={(tab: "canvas" | "assets") => { setLeftTab(tab); setLeftOpen(true); }} />}
          leftPanel={workspaceView !== "worldbook" ? <AssetboardPanel defaultTab={leftTab} onTabChange={setLeftTab} workflow={workflow} library={assetLibrary} selectedNodeId={selectedNodeId} onLocateNode={(nodeId: WorkflowNodeId) => { if (workspaceView !== "workflow") setWorkspaceView("workflow"); locateNode(nodeId); }} onRenameNode={handleTitleRename} onDuplicateNode={duplicateNode} onSendToAgent={(nodeId) => focusAgentOnNode(nodeId)} onCreateAssetNode={(assetId: string) => (workspaceView === "editing" ? dispatchTimelineDeliver(assetId) : createNodeFromAsset(assetId))} /> : <WorldbookSidebar document={worldbook} selectedId={worldbookSelectedId} query={worldbookQuery} kind={worldbookKind} onSelect={selectWorldbookEntry} onQueryChange={setWorldbookQuery} onKindChange={setWorldbookKind} onCreate={createWorldbookEntry} />}
          agentPanel={<AgentPanelSlot {...props} selectedNodeId={selectedNodeId} agentTargetTitle={agentTargetTitle} />}
          canvas={(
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
                 highlightedNodeIds={highlightedNodeIds}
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
                  onToggleHideEdges={() => setHideEdges((current: boolean) => { const next = !current; setBanner(next ? "已隐藏节点连线。" : "已显示节点连线。"); return next; })}
                  onToggleGridSnap={() => setGridSnap((current: boolean) => { const next = !current; setBanner(next ? "已开启网格吸附，拖动节点时将按 16px 对齐。" : "已关闭网格吸附。"); return next; })}
                  onToggleZoomMenu={() => { setZoomMenuOpen((current: boolean) => !current); setCanvasMiniMapOpen(false); }}
                 onZoomInputChange={setZoomInputValue}
                 onCommitZoomInput={commitZoomInput}
                 onZoomIn={() => changeCanvasZoom(CANVAS_ZOOM_STEP)}
                 onZoomOut={() => changeCanvasZoom(-CANVAS_ZOOM_STEP)}
                 onFit={() => fitCanvas()} onSetZoomPreset={setZoomPreset}
                 onOpenAdd={openToolbarMenu}
                  onToggleMoveTool={() => { setMoveToolActive((current: boolean) => !current); setBanner(moveToolActive ? "已切换到选择工具。" : "已切换到移动工具 (V)。"); }}
                 onOpenAssets={() => { setLeftOpen(true); if (window.matchMedia("(max-width: 1023px)").matches) setMobileLeftOpen(true); setBanner("素材库请通过左侧资产管理访问。"); }}
                  onOpenPanel={(nextPanel) => setCanvasPanel((current: null | "shortcuts" | "history" | "characters") => current === nextPanel ? null : nextPanel)}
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
                <CanvasContextMenuLayer
                contextMenu={contextMenu}
                canUndo={canvasUndoStack.length > 0}
                canRedo={canvasRedoStack.length > 0}
                onUndo={undoCanvasOp}
                onRedo={redoCanvasOp}
                onAdd={(x, y) => openMenu(null, toCanvasPoint(x, y))}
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
          )}
        />
      </section>
      {followNodeId ? <FollowPill title={getNodeTitle(workflow, followNodeId)} onCancel={() => setFollowNodeId(null)} /> : null}
      <WorkspaceHistoryDialog projectId={workflow.projectId} open={historyOpen} onOpenChange={setHistoryOpen} />
      {props.launch?.localFixture ? null : <CanvasCommentsLayer projectId={workflow.projectId} commentMode={commentMode} canvasZoom={canvasZoom} canvasPan={canvasPan} pendingAnchor={pendingAnchor} onPendingConsumed={() => setPendingAnchor(null)} />}

      {persistenceState === "conflict" ? (
        <div className="absolute left-1/2 top-14 z-[80] flex max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-md border border-accent-warning/35 bg-surface-popover/95 px-3 py-2 text-xs text-ink shadow-pop backdrop-blur-xl" role="alert">
          <span className="font-semibold">保存冲突</span>
          <button type="button" className="rounded-md border border-accent-warning/40 px-2 py-1 font-semibold text-accent-warning transition hover:bg-accent-warning/15" onClick={() => void resolveWorkspaceConflict("reload")}>加载远端版本</button>
          <button type="button" className="rounded-md bg-accent-warning px-2 py-1 font-bold text-surface-deep transition hover:bg-accent-warning/80" onClick={() => void resolveWorkspaceConflict("overwrite")}>保留当前并覆盖远端</button>
        </div>
      ) : null}

      {directorDesk ? (
        <DirectorDeskHost
          nodeId={directorDesk.nodeId}
          context={buildDirectorDeskContext(workflow, directorDesk.nodeId)}
          onClose={closeDirectorDesk}
          onCaptures={(captures) => receiveDirectorDeskCaptures(directorDesk.nodeId, captures)}
          onProjectSync={(project) => receiveDirectorDeskProject(directorDesk.nodeId, project)}
          onReferenceVideo={(video) => receiveDirectorDeskReferenceVideo(directorDesk.nodeId, video)}
          onPanoramaRemoved={() => setBanner("3D 导演台已移除同步场景图，画布节点仍保留输入连线。")}
          onRouteSync={(route) => handleDirectorRouteChange(directorDesk.nodeId, route)}
        />
      ) : null}
    </main>
  );
}

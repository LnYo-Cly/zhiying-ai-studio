"use client";
import { useCallback, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { createTextNodeContent, getRichTextDocument, markTextEditOpened, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import { CanvasAgentPanel } from "./canvas-agent-panel";
import { NodeDetailDrawer } from "@/components/canvas/node-detail-drawer";
import { RichTextEditorDialog } from "@/components/canvas/rich-text-editor";
import { WorkspaceShell } from "@/components/create/workspace-shell";
import { WorldbookEditor, WorldbookSidebar } from "@/components/worldbook/worldbook-panel";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import dynamic from "next/dynamic";
// 3D 导演台低频大件：打开时才加载。
const DirectorDeskHost = dynamic(() => import("./director-desk-host").then((m) => m.DirectorDeskHost), { ssr: false });
import { WorkflowSidebar } from "./workflow-sidebar";
import { CanvasToolbar } from "./canvas-toolbar";
import { CanvasStage } from "./canvas-stage";
import { CollabPresenceLayer, CollabPresenceAvatars } from "./collab-presence-layer";
import { FollowPill } from "./follow-pill";
import { getNodeTitle } from "./director-desk-utils";
import { CANVAS_ZOOM_STEP, getPersistenceLabel } from "./canvas-types";
import { useStageStabilizedProps } from "./use-stage-stabilized-props";
import { useSelectionMediaActions } from "./use-selection-media-actions";
import { CanvasMediaUploadHost } from "./canvas-media-upload-host";
import { useCollabPresenceSend } from "../hooks/use-collab-presence-send";
import { useCollabBring, useCollabFollow } from "../hooks/use-collab-follow";import { CanvasContextMenuLayer } from "./canvas-context-menu-layer";
import { WorkspaceHistoryDialog } from "./workspace-history-dialog";
import { CanvasCommentsLayer } from "./canvas-comments-layer";
import { useCommentMode } from "../hooks/use-comment-mode";
import { makeMenuResourceHandler } from "./canvas-menu-resource";

export function CanvasWorkspaceView(props: Record<string, any> & { onEmptyTemplate?: (flow: string) => void }) {
  const {
    persistenceState, workspaceView, setWorkspaceView, mobileLeftOpen, setMobileLeftOpen, mobileAgentOpen, setMobileAgentOpen, marqueeDraft, selectedNodeIds, startMarquee, dragDraft, multiDragDraft, resizeDraft,
    remotePresences, sendPresence, setCanvasPanPosition, setCanvasZoom, workflow, updateProjectTitle, leftOpen, agentOpen, setLeftOpen, setAgentOpen, exportWorkflow, clearCanvas, assetLibrary, selectedNodeId,
    locateNode, focusAgentOnNode, createNodeFromAsset, worldbook, worldbookSelectedId,
    worldbookQuery, worldbookKind, selectWorldbookEntry, setWorldbookQuery, setWorldbookKind, createWorldbookEntry, pendingAskUser, agentBusy, handleAskUserAnswer, agentMessages,
    agentPreview, agentSnapshots, agentTargetTitle, agentFocusToken, agentMentionItems, agentPresetMentions, liveRun,
    studioSessionId, followNodeId, setFollowNodeId, arrangeSelectedNodes, groupSelectedNodes, sendSelectionToChat,
    handleAgentSubmit, applyAgentPreview, setAgentPreview, setBanner, handleNewSession,
    undoAgentOperation, agentSessions, handleSelectSession, handleArchiveSession, handleRenameSession, handleUseSkill, handleRemoveSkill, sessionSkills, modelCatalog, currentModel,
    handleSwitchModel, handleRetryLast, handleCancelRun, handleRestoreSession, canvasViewportRef, canvasRootRef, canvasPatternRef, canvasDotRef,
    moveToolActive, canvasZoom, canvasPan, canvasZoomRef, canvasPanRef, canvasGridSize, canvasDotRadius, displayedEdges, visibleEdges,
    nodeMap, selectedEdgeId, visibleNodes, highlightedNodeIds, connectionDraft, displayedConnectionPreview, selectedNode, composerNodeId, editingTextNodeId, menuOpen,
    menuAnchorNodeId, menuPosition, quickConnect, quickConnectOptions, handleBackgroundClick, handleCanvasDoubleClick, handleCanvasContextMenu, startCanvasPan, handleCanvasDrop,
    selectEdge, selectNode, openMenu, openDirectorDesk, downloadTextNode, handlePortClick,
    handlePortPointerDown, beginEdgeReconnect, startNodeDrag, startGroupDrag, startNodeResize, handleTryAction, handleTitleRename, handleNodeContentChange,
    endInlineTextEdit, expandInlineTextEdit, beginInlineTextEdit,
    setWorkflow, setMenuOpen, setSelectedNodeId, setComposerNodeId, setEditingTextNodeId, setRichTextReturnMode, setRichTextNodeId, adaptMediaNodeBox,
    setDetailNodeId, handleComposerPromptCommit, applyComposerSubmission, removeComposerReference, addComposerReference, addComposerReferenceFromAsset,
    insertNode, duplicateNode, duplicateNodes, setQuickConnect, setConnectionDraft, setConnectionPreview, setContextMenu, handleQuickConnectPick, isLegalConnectionTarget,
    isCanvasEmpty, canvasMiniMapOpen, zoomMenuOpen, canvasPanel, hideEdges, gridSnap, zoomInputValue, miniMapWidth, miniMapHeight, miniMapProjection, miniMapSvgRef,
    miniMapMaskRef, miniMapDraggingRef, statusLine, showStatusLine, bannerAction, organizeCanvas, changeCanvasZoom, commitZoomInput, setZoomInputValue, fitCanvas, setZoomPreset,
    undoCanvasOp, redoCanvasOp, canvasUndoStack, canvasRedoStack, handleMiniMapPointerDown, handleMiniMapPointerMove, handleMiniMapPointerUp, richTextNode, closeRichTextEdit,
    detailNode, scrollNodesIntoView, ensureComposerInView, handleDirectorRouteChange, contextMenu, openToolbarMenu, toCanvasPoint,
    setCanvasMiniMapOpen, setZoomMenuOpen, setHideEdges, setGridSnap, setMoveToolActive, setCanvasPanel, selectedWorldbookEntry, setWorldbook, updateWorldbookEntry, deleteWorldbookEntry,
    handleContextAction, resolveWorkspaceConflict, deleteSelection, directorDesk, buildDirectorDeskContext, closeDirectorDesk, receiveDirectorDeskCaptures, receiveDirectorDeskProject,
    receiveDirectorDeskReferenceVideo,
  } = props;
  const onEmptyTemplate = props.onEmptyTemplate;
  // Stage props 稳定化：内联闭包会让 CanvasStage 的 memo 失效（banner/Agent 流式更新本不该重渲画布）。
  // 双击节点卡（非 text）= 打开详情抽屉（用户直觉主入口；Agent 引用走侧栏「发送给 Agent」）。
  const handleStageFocusAgent = useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId as Parameters<typeof setSelectedNodeId>[0]);    setDetailNodeId(nodeId as Parameters<typeof setDetailNodeId>[0]);
  }, [setDetailNodeId, setSelectedNodeId]);
  const handleStagePointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => { startMarquee(e, e.shiftKey); startCanvasPan(e); }, [startCanvasPan, startMarquee]);
  const handleStageInlineContentChange = useCallback((nodeId: Parameters<typeof handleNodeContentChange>[0], document: Parameters<typeof createTextNodeContent>[0]) => handleNodeContentChange(nodeId, createTextNodeContent(document)), [handleNodeContentChange]);
  const handleStageExpandTextEditor = useCallback((nodeId: Parameters<typeof markTextEditOpened>[1]) => {
    setWorkflow((current: WorkflowDocument) => markTextEditOpened(current, nodeId));
    setRichTextReturnMode("inline"); setEditingTextNodeId(nodeId); setComposerNodeId(null); setRichTextNodeId(nodeId);
  }, [setComposerNodeId, setEditingTextNodeId, setRichTextNodeId, setRichTextReturnMode, setWorkflow]);
  const handleStageComposerClose = useCallback(() => setComposerNodeId(null), [setComposerNodeId]);
  const handleStageMenuResource = useMemo(() => makeMenuResourceHandler({ selectedNodeId, setBanner, setMenuOpen, setCanvasPanel }), [selectedNodeId, setBanner, setMenuOpen, setCanvasPanel]);
  const { stageMarqueeRect, stageGroups, stageGetNodeTitle, handleCloseMenu, handleCloseQuickConnect, stageDragExemptIds } = useStageStabilizedProps({ workflow, canvasViewportRef, marqueeDraft, dragDraft, multiDragDraft, resizeDraft, setMenuOpen, setQuickConnect, setConnectionDraft, setConnectionPreview, setBanner });
  const { multiSelectProps } = useSelectionMediaActions({ projectId: workflow.projectId, selectedNodeIds, visibleNodes, setBanner, arrangeSelectedNodes, duplicateNode, duplicateNodes, groupSelectedNodes, sendSelectionToChat, workflow, applyComposerSubmission });

  // 协作 P1-4/P2：presence 发送（光标/选区/视口 camera——follow 的数据源）
  useCollabPresenceSend({ viewportRef: canvasViewportRef, sendPresence, toCanvasPoint, selectedNodeIds, camera: { x: canvasPan.x, y: canvasPan.y, zoom: canvasZoom } });
  const [followActorId, setFollowActorId] = useState(null as string | null);  const [historyOpen, setHistoryOpen] = useState(false);
  const { commentMode, setCommentMode, pendingAnchor, setPendingAnchor, onStageBackgroundClick } = useCommentMode(toCanvasPoint, (selectedNodeId as string | null) ?? null, handleBackgroundClick);
  useCollabBring({ setFollowActorId, setBanner });
  const writeFollowCamera = useCallback((pan: { x: number; y: number }, zoom: number) => { canvasZoomRef.current = zoom; setCanvasPanPosition(pan); setCanvasZoom(zoom); }, [canvasZoomRef, setCanvasPanPosition, setCanvasZoom]);
  useCollabFollow({ presences: remotePresences, followActorId, setFollowActorId, writeCamera: writeFollowCamera });
  return (
    <main className="relative h-dvh overflow-hidden bg-surface-app text-ink">
      <CanvasMediaUploadHost applyLocalMediaFile={props.applyLocalMediaFile} createNodeFromFile={props.createNodeFromFile} setBanner={setBanner} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_54%_38%,rgba(80,88,103,0.13),transparent_38%),linear-gradient(180deg,#17191b,#0f1011)]" />

      {persistenceState === "loading" ? (
        <div className="absolute inset-0 z-[90] grid place-items-center bg-surface-app/92 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 text-ink"><div className="size-10 animate-spin rounded-full border-2 border-line border-t-ink-soft" /><div className="text-sm font-black tracking-[-0.01em]">项目加载中...</div><div className="text-[11px] text-ink-floor">正在读取项目工作区和本地恢复副本</div></div>
        </div>
      ) : null}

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
          leftPanel={workspaceView !== "worldbook" ? <WorkflowSidebar workflow={workflow} library={assetLibrary} selectedNodeId={selectedNodeId} onLocateNode={locateNode} onSendToAgent={focusAgentOnNode} onCreateAssetNode={(assetId) => createNodeFromAsset(assetId)} /> : <WorldbookSidebar document={worldbook} selectedId={worldbookSelectedId} query={worldbookQuery} kind={worldbookKind} onSelect={selectWorldbookEntry} onQueryChange={setWorldbookQuery} onKindChange={setWorldbookKind} onCreate={createWorldbookEntry} />}
          agentPanel={<CanvasAgentPanel {...{
            pendingAskUser, agentBusy, liveRun, handleAskUserAnswer, agentMessages, agentPreview, agentSnapshots,
            agentTargetTitle, agentFocusToken, agentMentionItems, agentPresetMentions,
            attachableNode: selectedNodeId && agentTargetTitle ? { id: selectedNodeId, label: agentTargetTitle } : null,
            selectedSessionId: studioSessionId,            sessionTitle: agentSessions.find((s: { id: string; title: string }) => s.id === studioSessionId)?.title ?? null,
            onClose: () => setAgentOpen(false),            onExitFollow: () => setFollowNodeId(null), handleAgentSubmit, applyAgentPreview,
            setAgentPreview, setBanner, newAgentSession: handleNewSession, undoAgentOperation, agentSessions,
            handleSelectSession, handleArchiveSession, handleRestoreSession, handleRenameSession, handleUseSkill, handleRemoveSkill, sessionSkills, modelCatalog, currentModel, handleSwitchModel, handleRetryLast, handleCancelRun,
          }} />}
          canvas={workspaceView === "workflow" ? (
            <div className="absolute inset-0">
               <CollabPresenceLayer presences={remotePresences} canvasZoom={canvasZoom} canvasPan={canvasPan} />
               <CanvasStage
                 viewportRef={canvasViewportRef}
                 marqueeRect={stageMarqueeRect}
                 selectedNodeIds={selectedNodeIds}
                 rootRef={canvasRootRef}
                 patternRef={canvasPatternRef}
                 dotRef={canvasDotRef}
                 viewportClassName={"absolute inset-0 overflow-hidden overscroll-contain bg-surface-canvas touch-none " + (moveToolActive ? "cursor-grab active:cursor-grabbing" : "cursor-default")}
                 canvasZoom={canvasZoom}
                 canvasPan={canvasPan}
                 canvasZoomRef={canvasZoomRef}
                 canvasPanRef={canvasPanRef}
                 onGroupFrameDragStart={startGroupDrag}
                 canvasGridSize={canvasGridSize}
                 canvasDotRadius={canvasDotRadius}
                 displayedEdges={displayedEdges}
                 referenceEdges={visibleEdges}
                 projectId={workflow.projectId}
                 nodeMap={nodeMap}
                 selectedEdgeId={selectedEdgeId}
                 selectedNodeId={selectedNodeId}
                 visibleNodes={visibleNodes}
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
               />{isCanvasEmpty && !menuOpen ? (
                <div className="absolute inset-0 z-10 grid place-items-center px-6" aria-hidden={false} data-canvas-empty-guide>
                  <div className="pointer-events-auto flex flex-col items-center gap-3">
                    <button type="button" onClick={handleCanvasDoubleClick} className="group flex max-w-xs flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong bg-surface-node/60 px-8 py-6 text-center shadow-pop transition hover:border-accent-info/60 hover:bg-surface-node">
                      <Plus className="size-5 text-ink-floor transition group-hover:text-accent-info" aria-hidden />
                      <span className="text-sm font-bold text-ink-soft">双击画布添加节点</span>
                      <span className="text-[11px] leading-4 text-ink-muted">或从右侧 Agent 用一句话开始创作</span>
                    </button>
                    <div className="flex gap-2" data-canvas-empty-templates>
                      {[
                        { label: "剧本→分镜→视频", flow: "opening" },
                        { label: "AI 图片素材", flow: "image-assets:character-portrait" },
                        { label: "智能剪辑", flow: "clip" },
                      ].map((tpl) => (
                        <button key={tpl.flow} type="button"
                          onClick={() => onEmptyTemplate?.(tpl.flow)}
                          className="rounded-lg border border-line-soft bg-surface-node/70 px-3 py-1.5 text-[11px] font-semibold text-ink-muted transition hover:border-accent-info/50 hover:text-ink">
                          {tpl.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
               <CanvasToolbar
                 visibleNodes={visibleNodes}
                 selectedNodeId={selectedNodeId}
                 leftOpen={leftOpen}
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
                  onToggleLeft={() => { setLeftOpen((current: boolean) => !current); if (window.matchMedia("(max-width: 1023px)").matches) setMobileLeftOpen((current: boolean) => !current); }}
                 onOrganize={organizeCanvas}
                  onToggleMiniMap={() => { setCanvasMiniMapOpen((current: boolean) => !current); setZoomMenuOpen(false); }}
                  onToggleHideEdges={() => setHideEdges((current: boolean) => { const next = !current; setBanner(next ? "已隐藏节点连线。" : "已显示节点连线。"); return next; })}
                  onToggleGridSnap={() => setGridSnap((current: boolean) => { const next = !current; setBanner(next ? "已开启网格吸附，拖动节点时将按 16px 对齐。" : "已关闭网格吸附。"); return next; })}
                  onToggleZoomMenu={() => { setZoomMenuOpen((current: boolean) => !current); setCanvasMiniMapOpen(false); }}
                 onZoomInputChange={setZoomInputValue}
                 onCommitZoomInput={commitZoomInput}
                 onZoomIn={() => changeCanvasZoom(CANVAS_ZOOM_STEP)}
                 onZoomOut={() => changeCanvasZoom(-CANVAS_ZOOM_STEP)}
                 onFit={() => fitCanvas()}
                 onSetZoomPreset={setZoomPreset}
                 onOpenAdd={openToolbarMenu}
                  onToggleMoveTool={() => { setMoveToolActive((current: boolean) => !current); setBanner(moveToolActive ? "已切换到选择工具。" : "已切换到移动工具 (V)。"); }}
                 onOpenAssets={() => { setLeftOpen(true); if (window.matchMedia("(max-width: 1023px)").matches) setMobileLeftOpen(true); setBanner("素材库请通过左侧资产管理访问。"); }}
                  onOpenPanel={(nextPanel) => setCanvasPanel((current: null | "shortcuts" | "history" | "characters") => current === nextPanel ? null : nextPanel)}
                 onShowToolbox={() => setBanner("工具箱功能开发中。")}
                 onLocateNode={(nodeId) => { setSelectedNodeId(nodeId); scrollNodesIntoView(workflow, [nodeId]); }}
                 onShowTutorial={() => setBanner("教程：双击画布添加节点，按 Space 拖动画布，Ctrl+滚轮缩放。")}
                 onClosePanel={() => setCanvasPanel(null)}
                 onUndo={undoCanvasOp}
                 onRedo={redoCanvasOp}
                 canUndo={canvasUndoStack.length > 0}
                 canRedo={canvasRedoStack.length > 0}
                 onMiniMapPointerDown={handleMiniMapPointerDown}
                 onMiniMapPointerMove={handleMiniMapPointerMove}
                 onMiniMapPointerUp={handleMiniMapPointerUp}
               />{richTextNode?.kind === "text" ? (
                <RichTextEditorDialog
                  title={richTextNode.title}
                  content={getRichTextDocument(richTextNode.content?.kind === "text" ? richTextNode.content : undefined)}
                  onChange={(document) => handleNodeContentChange(richTextNode.id, createTextNodeContent(document))}
                  onClose={closeRichTextEdit}
                />
              ) : null}
              {detailNode ? (
                <NodeDetailDrawer
                  node={detailNode}
                  workflow={workflow}
                  shotQueue={props.shotQueue}
                  worldbook={worldbook}
                  onClose={() => setDetailNodeId(null)}
                  onContentChange={handleNodeContentChange}
                  onLocateNode={(nodeId) => { setSelectedNodeId(nodeId); scrollNodesIntoView(workflow, [nodeId]); }}
                  onDirectorRouteChange={handleDirectorRouteChange}
                  onOpenDirectorDesk={openDirectorDesk}
                />
              ) : null}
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
          ) : <WorldbookEditor document={worldbook} entry={selectedWorldbookEntry} onDocumentChange={(patch) => setWorldbook((current: WorldbookDocument) => ({ ...current, ...patch, updatedAt: new Date().toISOString() }))} onEntryChange={updateWorldbookEntry} onDelete={deleteWorldbookEntry} onCreate={createWorldbookEntry} />}
        />
      </section>
      {followNodeId ? <FollowPill title={getNodeTitle(workflow, followNodeId)} onCancel={() => setFollowNodeId(null)} /> : null}
      <WorkspaceHistoryDialog projectId={workflow.projectId} open={historyOpen} onOpenChange={setHistoryOpen} />
      <CanvasCommentsLayer projectId={workflow.projectId} commentMode={commentMode} canvasZoom={canvasZoom} canvasPan={canvasPan} pendingAnchor={pendingAnchor} onPendingConsumed={() => setPendingAnchor(null)} />

      {persistenceState === "conflict" ? (
        <div className="absolute left-1/2 top-14 z-[80] flex max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-md border border-accent-warning/35 bg-surface-popover/95 px-3 py-2 text-xs text-ink shadow-pop backdrop-blur-xl" role="alert">
          <span className="font-semibold">保存冲突</span>
          <button type="button" className="rounded-md border border-[#575044] px-2 py-1 font-semibold text-[#f4e8c8] hover:bg-[#393126]" onClick={() => void resolveWorkspaceConflict("reload")}>加载远端版本</button>
          <button type="button" className="rounded-md bg-[#e8dfcc] px-2 py-1 font-bold text-[#211f1a] hover:bg-surface-hover" onClick={() => void resolveWorkspaceConflict("overwrite")}>保留当前并覆盖远端</button>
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

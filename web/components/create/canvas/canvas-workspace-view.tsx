"use client";
import { useCallback, useRef, useState } from "react";
import { WorkspaceShell } from "@/components/create/workspace-shell";
import { WorldbookEditor, WorldbookSidebar } from "@/components/worldbook/worldbook-panel";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import { DirectorOverlayMount } from "./director-overlay-mount";
import { AssetboardPanel } from "./assetboard-panel";
import { AssetboardRail } from "./assetboard-rail";
import { CanvasLoadingOverlay, CanvasUnavailableOverlay } from "./canvas-state-overlays";
import { CollabPresenceAvatars } from "./collab-presence-layer";
import { FollowPill } from "./follow-pill";
import { getNodeTitle } from "./director-desk-utils";
import { getPersistenceLabel } from "./canvas-types";
import { CanvasMediaUploadHost } from "./canvas-media-upload-host";
import { useCollabPresenceSend } from "../hooks/use-collab-presence-send";
import { useCollabBring, useCollabFollow } from "../hooks/use-collab-follow";
import { EditingSurfaceSlot, useTimelineOpenEvent, dispatchTimelineDeliver } from "./editing-surface-slot";
import { AgentPanelSlot } from "./agent-panel-slot";
import { WorkspaceHistoryDialog } from "./workspace-history-dialog";
import { CanvasCommentsLayer } from "./canvas-comments-layer";
import { getStoredUser } from "@/lib/auth/auth-client";
import { useCommentMode } from "../hooks/use-comment-mode";
import { StoryboardView } from "./storyboard-view";
import { useStoryboardActions } from "./storyboard-actions";
import { useShotClaimHost } from "../hooks/use-shot-claim-host";
import { CanvasViewSurface } from "./canvas-view-surface";
import { CanvasWorkflowSurface } from "./canvas-workflow-surface";
import { CanvasCommandPalette } from "./canvas-command-palette";

export function CanvasWorkspaceView(props: Record<string, any> & { onEmptyTemplate?: (flow: string) => void }) {
  const {
    persistenceState, workspaceView, setWorkspaceView, mobileLeftOpen, setMobileLeftOpen, mobileAgentOpen, setMobileAgentOpen, selectedNodeIds,
    remotePresences, sendPresence, setCanvasPanPosition, setCanvasZoom, workflow, updateProjectTitle, leftOpen, agentOpen, setLeftOpen, setAgentOpen, exportWorkflow, importWorkflow, clearCanvas, assetLibrary, selectedNodeId,
    locateNode, focusAgentOnNode, createNodeFromAsset, worldbook, worldbookSelectedId,
    worldbookQuery, worldbookKind, selectWorldbookEntry, setWorldbookQuery, setWorldbookKind, createWorldbookEntry,
    agentTargetTitle, followNodeId, setFollowNodeId, setBanner, canvasViewportRef, canvasZoom, canvasPan, canvasZoomRef,
    handleBackgroundClick, handleTitleRename, handleNodeContentChange, setWorkflowSynced, setDetailNodeId, setAgentPrefill, duplicateNode, toCanvasPoint,
    selectedWorldbookEntry, setWorldbook, updateWorldbookEntry, deleteWorldbookEntry,
    resolveWorkspaceConflict, directorDesk, closeDirectorDesk, receiveDirectorDeskCaptures, receiveDirectorDeskReferenceVideo,
  } = props;
  const { onAddToChat: handleStoryboardAddToChat, onOpenDetails: handleStoryboardOpenDetails } = useStoryboardActions({
    focusAgentOnNode, locateNode, setAgentPrefill, setDetailNodeId, setBanner,
  });
  // C4 镜头认领宿主：项目成员 + 认领写回通道（故事板与画布右键菜单共用）。
  const { currentUser: shotClaimUser, members: projectMembers, patchShotClaim } = useShotClaimHost({
    projectId: workflow.projectId,
    localFixture: Boolean(props.launch?.localFixture),
    readOnly: Boolean(props.launch?.readOnly),
    getWorkflow: () => workflow,
    setWorkflowSynced,
    pushCanvasSnapshot: props.pushCanvasSnapshot,
  });
  // 协作 P1-4/P2：presence 发送（光标/选区/视口 camera——follow 的数据源）
  useCollabPresenceSend({ viewportRef: canvasViewportRef, sendPresence, toCanvasPoint, selectedNodeIds, camera: { x: canvasPan.x, y: canvasPan.y, zoom: canvasZoom } });
  const [followActorId, setFollowActorId] = useState(null as string | null);  const [historyOpen, setHistoryOpen] = useState(false);  const [commandOpen, setCommandOpen] = useState(false);  const [leftTab, setLeftTab] = useState<"canvas" | "assets">("canvas");
  const paletteImportRef = useRef<HTMLInputElement | null>(null);
  const { commentMode, setCommentMode, pendingAnchor, setPendingAnchor, onStageBackgroundClick } = useCommentMode(toCanvasPoint, (selectedNodeId as string | null) ?? null, handleBackgroundClick);
  useCollabBring({ setFollowActorId, setBanner });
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
          onViewChange={(nextView) => {
            setWorkspaceView(nextView);
            setMobileLeftOpen(false);
            setMobileAgentOpen(false);
            if (nextView === "worldbook" && window.matchMedia("(min-width: 1024px)").matches) setLeftOpen(true);
          }}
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
          onExportWorkflow={exportWorkflow} onImportWorkflow={props.launch?.readOnly ? undefined : importWorkflow} onClearCanvas={clearCanvas} onOpenHistory={() => setHistoryOpen(true)} onOpenCommandPalette={() => setCommandOpen(true)} commentMode={commentMode} onToggleCommentMode={() => setCommentMode((v) => !v)}
          leftRail={<AssetboardRail view={workspaceView} onOpenTab={(tab: "canvas" | "assets") => { setLeftTab(tab); setLeftOpen(true); }} onToggleWorldbook={() => setLeftOpen((current: boolean) => !current)} />}
          leftPanel={workspaceView !== "worldbook" ? <AssetboardPanel defaultTab={leftTab} onTabChange={setLeftTab} workflow={workflow} library={assetLibrary} selectedNodeId={selectedNodeId} onLocateNode={(nodeId: WorkflowNodeId) => { if (workspaceView !== "workflow") setWorkspaceView("workflow"); locateNode(nodeId); }} onRenameNode={handleTitleRename} onDuplicateNode={duplicateNode} onSendToAgent={(nodeId) => focusAgentOnNode(nodeId)} onCreateAssetNode={(assetId: string) => (workspaceView === "editing" ? dispatchTimelineDeliver(assetId) : createNodeFromAsset(assetId))} /> : <WorldbookSidebar document={worldbook} selectedId={worldbookSelectedId} query={worldbookQuery} kind={worldbookKind} onSelect={selectWorldbookEntry} onQueryChange={setWorldbookQuery} onKindChange={setWorldbookKind} onCreate={createWorldbookEntry} />}
          agentPanel={<AgentPanelSlot {...props} selectedNodeId={selectedNodeId} agentTargetTitle={agentTargetTitle} />}
          canvas={(
            <CanvasViewSurface
              view={workspaceView}
              workflow={<CanvasWorkflowSurface {...props} onStageBackgroundClick={onStageBackgroundClick} />}
              storyboard={<StoryboardView workflow={workflow} onAddToChat={handleStoryboardAddToChat} onOpenDetails={handleStoryboardOpenDetails} currentUser={shotClaimUser} members={projectMembers} readOnly={Boolean(props.launch?.readOnly)} onPatchShotClaim={patchShotClaim} />}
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
      <CanvasCommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        nodes={props.visibleNodes ?? []}
        worldbookEntries={worldbook.entries ?? []}
        readOnly={Boolean(props.launch?.readOnly)}
        onLocateNode={(nodeId) => { if (workspaceView !== "workflow") setWorkspaceView("workflow"); locateNode(nodeId); }}
        onSelectWorldbookEntry={(entryId) => { setWorkspaceView("worldbook"); if (window.matchMedia("(min-width: 1024px)").matches) setLeftOpen(true); selectWorldbookEntry(entryId); }}
        onChangeView={(nextView) => { setWorkspaceView(nextView); if (nextView === "worldbook" && window.matchMedia("(min-width: 1024px)").matches) setLeftOpen(true); }}
        onToggleAgent={() => { if (window.matchMedia("(max-width: 1023px)").matches) { setMobileAgentOpen((current: boolean) => !current); return; } setAgentOpen((current: boolean) => !current); }}
        onInsertNode={props.launch?.readOnly ? undefined : (kind) => { if (workspaceView !== "workflow") setWorkspaceView("workflow"); props.insertNode(kind); }}
        onFitCanvas={() => { if (workspaceView !== "workflow") setWorkspaceView("workflow"); props.fitCanvas(); }}
        onOrganizeCanvas={props.launch?.readOnly ? undefined : () => { if (workspaceView !== "workflow") setWorkspaceView("workflow"); props.organizeCanvas(); }}
        onExportWorkflow={exportWorkflow}
        onImportWorkflow={props.launch?.readOnly ? undefined : () => paletteImportRef.current?.click()}
        onOpenHistory={() => setHistoryOpen(true)}
      />
      {!props.launch?.readOnly ? (
        <input
          ref={paletteImportRef}
          type="file"
          accept=".json,.zhiying.json,application/json"
          className="hidden"
          aria-label="通过命令面板导入工作流文件"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importWorkflow(file);
          }}
        />
      ) : null}
      {props.launch?.localFixture ? null : <CanvasCommentsLayer projectId={workflow.projectId} currentUserId={getStoredUser()?.userId ?? ""} commentMode={commentMode} canvasZoom={canvasZoom} canvasPan={canvasPan} pendingAnchor={pendingAnchor} onPendingConsumed={() => setPendingAnchor(null)} />}

      {persistenceState === "conflict" ? (
        <div className="absolute left-1/2 top-14 z-[80] flex max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-md border border-accent-warning/35 bg-surface-popover/95 px-3 py-2 text-xs text-ink shadow-pop backdrop-blur-xl" role="alert">
          <span className="font-semibold">保存冲突</span>
          <button type="button" className="rounded-md border border-accent-warning/40 px-2 py-1 font-semibold text-accent-warning transition hover:bg-accent-warning/15" onClick={() => void resolveWorkspaceConflict("reload")}>加载远端版本</button>
          <button type="button" className="rounded-md bg-accent-warning px-2 py-1 font-bold text-surface-deep transition hover:bg-accent-warning/80" onClick={() => void resolveWorkspaceConflict("overwrite")}>保留当前并覆盖远端</button>
        </div>
      ) : null}

      <DirectorOverlayMount
        directorDesk={directorDesk}
        workflow={workflow}
        onClose={closeDirectorDesk}
        onDeleteImageNode={props.deleteNodeById}
        onReceiveCaptures={receiveDirectorDeskCaptures}
        onReceiveReferenceVideo={receiveDirectorDeskReferenceVideo}
        setBanner={setBanner}
        setWorkflowSynced={setWorkflowSynced}
      />
    </main>
  );
}

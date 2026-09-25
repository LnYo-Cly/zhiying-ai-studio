"use client";
import { useCallback, useState } from "react";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { WorkspaceShell } from "@/components/create/workspace-shell";
import { WorldbookSidebar } from "@/components/worldbook/worldbook-panel";
import dynamic from "next/dynamic";
// 3D 导演台低频大件：打开时才加载。
const DirectorDeskHost = dynamic(() => import("./director-desk-host").then((m) => m.DirectorDeskHost), { ssr: false });
import { AssetboardPanel } from "./assetboard-panel";
import { CanvasRail } from "./canvas-rail";
import { CanvasLoadingOverlay, CanvasUnavailableOverlay } from "./canvas-state-overlays";
import { CollabPresenceAvatars } from "./collab-presence-layer";
import { FollowPill } from "./follow-pill";
import { getNodeTitle } from "./director-desk-utils";
import { getPersistenceLabel } from "./canvas-types";
import { CanvasMediaUploadHost } from "./canvas-media-upload-host";
import { useCollabPresenceSend } from "../hooks/use-collab-presence-send";
import { useCollabBring, useCollabFollow } from "../hooks/use-collab-follow";
import { dispatchTimelineDeliver } from "./editing-surface-slot";
import { AgentPanelSlot } from "./agent-panel-slot";
import { WorkspaceHistoryDialog } from "./workspace-history-dialog";
import { restoreHistoryNodeToCanvas } from "./canvas-history-restore";
import type { HistorySnapshotNode } from "@/lib/zhiying/workspace-history-api";
import { CanvasCommentsLayer } from "./canvas-comments-layer";
import { useCommentMode } from "../hooks/use-comment-mode";
import { CanvasViewSlot } from "./canvas-view-slot";

// 工作区装配层：LibTV 语法——画布全幅，窄轨常驻，面板/Agent 均为按需浮层。
// 视图内容与 stage 派生回调在 CanvasViewSlot；本文件只负责 shell 插槽接线。
export function CanvasWorkspaceView(props: Record<string, any> & { onEmptyTemplate?: (flow: string) => void }) {
  const {
    persistenceState, workspaceView, setWorkspaceView, mobileLeftOpen, setMobileLeftOpen, mobileAgentOpen, setMobileAgentOpen, selectedNodeIds,
    remotePresences, sendPresence, setCanvasPanPosition, setCanvasZoom, workflow, updateProjectTitle, leftOpen, agentOpen, setLeftOpen, setAgentOpen, exportWorkflow, clearCanvas, assetLibrary, selectedNodeId,
    locateNode, focusAgentOnNode, createNodeFromAsset, worldbook, worldbookSelectedId,
    worldbookQuery, worldbookKind, selectWorldbookEntry, setWorldbookQuery, setWorldbookKind, createWorldbookEntry,
    agentTargetTitle, followNodeId, setFollowNodeId, setBanner,
    canvasViewportRef, moveToolActive, canvasZoom, canvasPan, canvasZoomRef,
    resolveWorkspaceConflict, directorDesk, buildDirectorDeskContext, closeDirectorDesk, receiveDirectorDeskCaptures, receiveDirectorDeskProject,
    receiveDirectorDeskReferenceVideo, handleDirectorRouteChange, toCanvasPoint,
    setMoveToolActive, setCanvasPanel, canvasPanel,
    undoCanvasOp, redoCanvasOp, canvasUndoStack, canvasRedoStack, handleBackgroundClick,
  } = props;

  // 协作 P1-4/P2：presence 发送（光标/选区/视口 camera——follow 的数据源）
  useCollabPresenceSend({ viewportRef: canvasViewportRef, sendPresence, toCanvasPoint, selectedNodeIds, camera: { x: canvasPan.x, y: canvasPan.y, zoom: canvasZoom } });
  const [followActorId, setFollowActorId] = useState(null as string | null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [leftTab, setLeftTab] = useState<"canvas" | "assets">("canvas");
  const { commentMode, setCommentMode, pendingAnchor, setPendingAnchor, onStageBackgroundClick } = useCommentMode(toCanvasPoint, (selectedNodeId as string | null) ?? null, handleBackgroundClick);
  useCollabBring({ setFollowActorId, setBanner });
  const writeFollowCamera = useCallback((pan: { x: number; y: number }, zoom: number) => { canvasZoomRef.current = zoom; setCanvasPanPosition(pan); setCanvasZoom(zoom); }, [canvasZoomRef, setCanvasPanPosition, setCanvasZoom]);
  useCollabFollow({ presences: remotePresences, followActorId, setFollowActorId, writeCamera: writeFollowCamera });
  const toggleAgent = useCallback(() => {
    // <lg 时浮层 aside 不渲染，窄屏切移动 Sheet（否则 Bot 钮在移动端无反馈）。
    if (window.matchMedia("(max-width: 1023px)").matches) { setMobileAgentOpen((current: boolean) => !current); return; }
    setAgentOpen((current: boolean) => !current);
  }, [setAgentOpen, setMobileAgentOpen]);

  // G4「回画布」：历史快照节点克隆落视口中心 → 聚焦（不走 insertNode——
  // 它只按 kind 建空节点；这里需要整份快照内容）。
  const restoreHistoryNode = (node: HistorySnapshotNode) => {
    const result = restoreHistoryNodeToCanvas(workflow, node, props.getCanvasCenterPoint());
    if (!result) {
      setBanner("该节点类型在当前版本已不可用。");
      return;
    }
    props.pushCanvasSnapshot();
    props.setWorkflowSynced(result.workflow);
    setHistoryOpen(false);
    if (workspaceView !== "workflow") setWorkspaceView("workflow");
    locateNode(result.nodeId);
    setBanner(`已把「${node.title}」放回画布。`);
  };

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
          onToggleAgent={toggleAgent}
          mobileLeftOpen={mobileLeftOpen} mobileAgentOpen={mobileAgentOpen}
          onCloseMobileLeft={() => setMobileLeftOpen(false)} onCloseMobileAgent={() => setMobileAgentOpen(false)}
          persistenceLabel={getPersistenceLabel(persistenceState)} projectId={workflow.projectId}
          presenceAvatars={<CollabPresenceAvatars presences={remotePresences} followActorId={followActorId} onFollow={setFollowActorId} onBringEveryone={() => sendPresence({ cursor: null, selectedNodeIds, camera: { x: canvasPan.x, y: canvasPan.y, zoom: canvasZoom }, bring: Date.now() })} />}
          onExportWorkflow={exportWorkflow} onClearCanvas={clearCanvas} onOpenHistory={() => setHistoryOpen(true)} commentMode={commentMode} onToggleCommentMode={() => setCommentMode((v) => !v)}
          leftRail={(
            <CanvasRail
              view={workspaceView}
              leftOpen={leftOpen}
              onOpenTab={(tab) => {
                if (window.matchMedia("(max-width: 1023px)").matches) { setMobileLeftOpen(true); return; }
                // 再点已激活 tab = 收起浮层（窄轨即开关键的语义）。
                if (tab === "worldbook") { setLeftOpen((current: boolean) => !current); return; }
                if (leftOpen && leftTab === tab) { setLeftOpen(false); return; }
                setLeftTab(tab);
                setLeftOpen(true);
              }}
              panel={canvasPanel}
              onOpenPanel={(nextPanel) => setCanvasPanel((current: null | "shortcuts" | "history") => current === nextPanel ? null : nextPanel)}
              onClosePanel={() => setCanvasPanel(null)}
              agentOpen={agentOpen}
              onToggleAgent={toggleAgent}
              moveToolActive={moveToolActive}
              onToggleMoveTool={() => { setMoveToolActive((current: boolean) => !current); setBanner(moveToolActive ? "已切换到选择工具。" : "已切换到移动工具 (V)。"); }}
              canUndo={canvasUndoStack.length > 0}
              canRedo={canvasRedoStack.length > 0}
              onUndo={undoCanvasOp}
              onRedo={redoCanvasOp}
            />
          )}
          leftPanel={workspaceView !== "worldbook" ? <AssetboardPanel defaultTab={leftTab} onTabChange={setLeftTab} workflow={workflow} library={assetLibrary} selectedNodeId={selectedNodeId} onLocateNode={(nodeId: WorkflowNodeId) => { if (workspaceView !== "workflow") setWorkspaceView("workflow"); locateNode(nodeId); }} onRenameNode={props.handleTitleRename} onDuplicateNode={props.duplicateNode} onSendToAgent={(nodeId) => focusAgentOnNode(nodeId)} onCreateAssetNode={(assetId: string) => (workspaceView === "editing" ? dispatchTimelineDeliver(assetId) : createNodeFromAsset(assetId))} /> : <WorldbookSidebar document={worldbook} selectedId={worldbookSelectedId} query={worldbookQuery} kind={worldbookKind} onSelect={selectWorldbookEntry} onQueryChange={setWorldbookQuery} onKindChange={setWorldbookKind} onCreate={createWorldbookEntry} />}
          agentPanel={<AgentPanelSlot {...props} selectedNodeId={selectedNodeId} agentTargetTitle={agentTargetTitle} />}
          canvas={<CanvasViewSlot {...props} onStageBackgroundClick={onStageBackgroundClick} />}
        />
      </section>
      {followNodeId ? <FollowPill title={getNodeTitle(workflow, followNodeId)} onCancel={() => setFollowNodeId(null)} /> : null}
      <WorkspaceHistoryDialog projectId={workflow.projectId} open={historyOpen} onOpenChange={setHistoryOpen} onRestoreNode={props.launch?.readOnly ? undefined : restoreHistoryNode} />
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
          onPanoramaRemoved={() => setBanner("3D-BOX 已移除同步场景图，画布节点仍保留输入连线。")}
          onRouteSync={(route) => handleDirectorRouteChange(directorDesk.nodeId, route)}
        />
      ) : null}
    </main>
  );
}

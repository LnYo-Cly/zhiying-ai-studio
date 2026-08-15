import { useMemo, useRef } from "react";
import { createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { formatLaunchAgentNote, formatLaunchBanner, type CanvasLaunchParams } from "@/lib/zhiying/launch-params";
import { buildOpeningDraft } from "@/lib/zhiying/opening-draft";
import { createDefaultWorldbook } from "@/lib/zhiying/worldbook-model";
import { useCanvasConnections } from "./use-canvas-connections";
import { useCanvasHistory } from "./use-canvas-history";
import { useCanvasInteractions } from "./use-canvas-interactions";
import { useCanvasNavigation } from "./use-canvas-navigation";
import { useCanvasViewport } from "./use-canvas-viewport";
import { useCanvasWorkspaceState } from "./use-canvas-workspace-state";
import { getNodeTitle } from "../canvas/director-desk-utils";

export function useCanvasWorkspaceSetup(launch: CanvasLaunchParams) {
  const launchBanner = useMemo(() => formatLaunchBanner(launch), [launch.prompt, launch.model, launch.ratio, launch.duration, launch.hasPrompt]);
  const openingBundle = useMemo(() => launch.hasPrompt ? buildOpeningDraft(launch) : null, [launch.prompt, launch.model, launch.ratio, launch.duration, launch.projectId, launch.hasPrompt]);
  const launchAgentNote = useMemo(() => openingBundle?.agentNote || formatLaunchAgentNote(launch), [openingBundle, launch.prompt, launch.model, launch.ratio, launch.duration, launch.hasPrompt]);
  const seedWorkflow = useMemo(() => {
    if (openingBundle) return openingBundle.workflow;
    const empty = createEmptyWorkflow();
    return launch.projectId ? { ...empty, projectId: launch.projectId } : empty;
  }, [openingBundle, launch.projectId]);
  const seedWorldbook = useMemo(() => openingBundle?.worldbook ?? createDefaultWorldbook(seedWorkflow.projectId), [openingBundle, seedWorkflow.projectId]);
  const state = useCanvasWorkspaceState(seedWorkflow, seedWorldbook, launchBanner || "");
  const suppressCanvasClickRef = useRef(false);
  const suppressNodeClickRef = useRef(false);
  const history = useCanvasHistory({ workflow: state.workflow, worldbook: state.worldbook, setWorkflow: state.setWorkflow, setWorldbook: state.setWorldbook, setBanner: state.setBanner });
  const viewport = useCanvasViewport({ workflow: state.workflow, gridSnap: state.gridSnap, setWorkflow: state.setWorkflow, setBanner: state.setBanner, onPushSnapshot: history.pushCanvasSnapshot });
  const navigation = useCanvasNavigation({ canvasViewportRef: viewport.canvasViewportRef, canvasZoomRef: viewport.canvasZoomRef, canvasPanRef: viewport.canvasPanRef, setCanvasPanPosition: viewport.setCanvasPanPosition });
  const connections = useCanvasConnections({ workflow: state.workflow, setWorkflow: state.setWorkflow, setSelectedNodeId: state.setSelectedNodeId, setSelectedEdgeId: state.setSelectedEdgeId, setMenuOpen: state.setMenuOpen, setComposerNodeId: state.setComposerNodeId, pushCanvasSnapshot: history.pushCanvasSnapshot, setBanner: state.setBanner, getNodeTitle, toCanvasPoint: navigation.toCanvasPoint, scrollNodesIntoView: navigation.scrollNodesIntoView, readOnly: launch.readOnly });
  const interactions = useCanvasInteractions({ workflow: state.workflow, setSelectedNodeId: state.setSelectedNodeId, setSelectedEdgeId: state.setSelectedEdgeId, setMenuOpen: state.setMenuOpen, setConnectionDraft: connections.setConnectionDraft, setDragDraft: state.setDragDraft, setResizeDraft: state.setResizeDraft, setPanDraft: state.setPanDraft, canvasViewportRef: viewport.canvasViewportRef, canvasPanRef: viewport.canvasPanRef, moveToolActive: state.moveToolActive, selectedNodeIds: state.selectedNodeIds, setMultiDragDraft: state.setMultiDragDraft, setMarqueeDraft: state.setMarqueeDraft, suppressCanvasClickRef, suppressNodeClickRef, spacePressedRef: viewport.spacePressedRef, panMovedRef: viewport.panMovedRef, cancelCanvasAnimation: viewport.cancelCanvasAnimation });
  const { startNodeDrag, startNodeResize, startCanvasPan, startMarquee } = interactions;
  return { launch, launchBanner, launchAgentNote, seedWorkflow, seedWorldbook, suppressCanvasClickRef, suppressNodeClickRef, ...state, ...history, ...viewport, ...navigation, ...connections, startNodeDrag, startNodeResize, startCanvasPan, startMarquee };
}

export type CanvasWorkspaceSetup = ReturnType<typeof useCanvasWorkspaceSetup>;

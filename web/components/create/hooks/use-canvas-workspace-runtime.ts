import { useEffect, useRef, useState } from "react";
import { m1SeedAssetLibrary } from "@/lib/zhiying/asset-fixtures";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import { getWorkflowNode } from "@/lib/zhiying/workflow-model";
import { type WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";
import type { DirectorDeskExportReceipt } from "../canvas/canvas-types";
import { buildDirectorDeskContext } from "../canvas/director-desk-utils";
import { useCanvasGestures } from "./use-canvas-gestures";
import { useCanvasNodeActions } from "./use-canvas-node-actions";
import { useDirectorDesk } from "./use-director-desk";
import { useWorkspacePersistence } from "./use-workspace-persistence";
import type { CanvasWorkspaceSetup } from "./use-canvas-workspace-setup";
import { CANVAS_DESKTOP_FIT_ZOOM, DEFAULT_CANVAS_PAN } from "../canvas/canvas-types";

type LocalWorkspaceLoadedHandler = (workflow: CanvasWorkspaceSetup["workflow"], worldbook: CanvasWorkspaceSetup["worldbook"], snapshots: WorkspaceSnapshot[]) => void;

export function useCanvasWorkspaceRuntime({ setup, onLocalWorkspaceLoaded }: { setup: CanvasWorkspaceSetup; onLocalWorkspaceLoaded: LocalWorkspaceLoadedHandler }) {
  const { workflow, worldbook, seedWorkflow, seedWorldbook, launch, setWorkflow, setWorldbook, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setEditingTextNodeId, setRichTextNodeId, setRichTextReturnMode, setMenuOpen, setConnectionDraft, setDirectorDesk, setBanner, canvasZoomRef, gridSnapRef, panMovedRef, dragDraft, setDragDraft, resizeDraft, setResizeDraft, panDraft, setPanDraft, setCanvasPanPosition, cancelCanvasAnimation, fitCanvas, setCanvasZoom } = setup;
  const persistence = useWorkspacePersistence({ launch, seedWorkflow, seedWorldbook, workflow, worldbook, setWorkflow, setWorldbook, setBanner, onLocalWorkspaceLoaded, cancelCanvasAnimation });
  const [assetLibrary] = useState<AssetLibrary>(m1SeedAssetLibrary);
  const directorExportPromisesRef = useRef(new Map<string, Promise<DirectorDeskExportReceipt>>());
  const directorActions = useDirectorDesk({ workflow, workflowRef: persistence.workflowRef, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setMenuOpen, setConnectionDraft, setDirectorDesk, setBanner, exportPromises: directorExportPromisesRef.current, buildContext: buildDirectorDeskContext });
  const nodeActions = useCanvasNodeActions({ workflow, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setEditingTextNodeId, setRichTextNodeId, setRichTextReturnMode, setBanner, pushCanvasSnapshot: setup.pushCanvasSnapshot, getNode: getWorkflowNode, scrollNodesIntoView: setup.scrollNodesIntoView });

  useCanvasGestures({ workflow, setWorkflow, dragDraft, setDragDraft, resizeDraft, setResizeDraft, panDraft, setPanDraft, canvasZoomRef, gridSnapRef, panMovedRef, setCanvasPanPosition, pushCanvasSnapshot: setup.pushCanvasSnapshot, suppressCanvasClickRef: setup.suppressCanvasClickRef, suppressNodeClickRef: setup.suppressNodeClickRef, setBanner });

  useEffect(() => {
    const initialZoom = window.matchMedia("(max-width: 767px)").matches ? 1 : CANVAS_DESKTOP_FIT_ZOOM;
    canvasZoomRef.current = initialZoom;
    setCanvasZoom(initialZoom);
    setCanvasPanPosition(DEFAULT_CANVAS_PAN);
    const frame = window.requestAnimationFrame(() => { if (persistence.workflowLoadedRef.current) fitCanvas(persistence.workflowRef.current); });
    return () => window.cancelAnimationFrame(frame);
  }, [seedWorkflow]);

  return { persistenceState: persistence.persistenceState, resolveWorkspaceConflict: persistence.resolveWorkspaceConflict, assetLibrary, ...directorActions, ...nodeActions };
}

export type CanvasWorkspaceRuntime = ReturnType<typeof useCanvasWorkspaceRuntime>;

"use client";

import { useEffect } from "react";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { NodeContent, WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { WorkspaceView } from "../workspace-shell";
import { FilmWorkspaceSurface, TIMELINE_OPEN_EVENT } from "./film-workspace-surface";

export { dispatchTimelineDeliver } from "./film-workspace-surface";

/** 成片节点卡双击 → 剪辑页签（FilmWorkspaceSurface 同一事件里激活对应时间线）。 */
export function useTimelineOpenEvent(onOpen: () => void) {
  useEffect(() => {
    window.addEventListener(TIMELINE_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(TIMELINE_OPEN_EVENT, onOpen);
  }, [onOpen]);
}

/** 剪辑页签 slot：把 FilmWorkspaceSurface 的 prop 装配从 canvas-workspace-view 拆出（控规模）。 */
export function EditingSurfaceSlot({ view, workflow, readOnly, assetLibrary, onNodeContentChange, setWorkflowSynced, pushCanvasSnapshot, onRenameNode, onDeleteNode, onLocateNode, onOpenWorkflow, setBanner }: {
  view: WorkspaceView;
  workflow: WorkflowDocument;
  readOnly?: boolean;
  assetLibrary: AssetLibrary;
  onNodeContentChange: (nodeId: WorkflowNodeId, content: NodeContent) => void;
  setWorkflowSynced: (value: WorkflowDocument | ((current: WorkflowDocument) => WorkflowDocument)) => void;
  pushCanvasSnapshot: () => void;
  onRenameNode: (nodeId: WorkflowNodeId, title: string) => void;
  onDeleteNode: (nodeId: WorkflowNodeId) => void;
  onLocateNode: (nodeId: WorkflowNodeId) => void;
  onOpenWorkflow: () => void;
  setBanner: (message: string) => void;
}) {
  return (
    <FilmWorkspaceSurface
      workflow={workflow}
      active={view === "editing"}
      readOnly={readOnly}
      assetLibrary={assetLibrary}
      projectTitle={workflow.title}
      onNodeContentChange={onNodeContentChange}
      setWorkflowSynced={setWorkflowSynced}
      pushCanvasSnapshot={pushCanvasSnapshot}
      onRenameNode={onRenameNode}
      onDeleteNode={onDeleteNode}
      onLocateNode={onLocateNode}
      onOpenWorkflow={onOpenWorkflow}
      setBanner={setBanner}
    />
  );
}

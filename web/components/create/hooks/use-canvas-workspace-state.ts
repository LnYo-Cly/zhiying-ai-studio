import { useState } from "react";
import type { WorkflowDocument, WorkflowEdgeId, WorkflowNodeId, WorkflowPoint } from "@/lib/zhiying/workflow-model";
import type { WorldbookDocument, WorldbookEntryKind } from "@/lib/zhiying/worldbook-model";
import type { WorkspaceView } from "@/components/create/workspace-shell";
import type { DirectorDeskState, DragDraft, PanDraft, ResizeDraft } from "../canvas/canvas-types";

export function useCanvasWorkspaceState(seedWorkflow: WorkflowDocument, seedWorldbook: WorldbookDocument, initialBanner: string) {
  const [workflow, setWorkflow] = useState(seedWorkflow);
  const [selectedNodeId, setSelectedNodeId] = useState<WorkflowNodeId | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<WorkflowEdgeId | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchorNodeId, setMenuAnchorNodeId] = useState<WorkflowNodeId | null>(null);
  const [menuPosition, setMenuPosition] = useState<WorkflowPoint | null>(null);
  const [dragDraft, setDragDraft] = useState<DragDraft | null>(null);
  const [resizeDraft, setResizeDraft] = useState<ResizeDraft | null>(null);
  const [panDraft, setPanDraft] = useState<PanDraft | null>(null);
  const [banner, setBanner] = useState(initialBanner);
  const [directorDesk, setDirectorDesk] = useState<DirectorDeskState | null>(null);
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>("workflow");
  const [leftOpen, setLeftOpen] = useState(true);
  const [agentOpen, setAgentOpen] = useState(true);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileAgentOpen, setMobileAgentOpen] = useState(false);
  const [worldbook, setWorldbook] = useState(seedWorldbook);
  const [worldbookSelectedId, setWorldbookSelectedId] = useState<string | null>(null);
  const [worldbookQuery, setWorldbookQuery] = useState("");
  const [worldbookKind, setWorldbookKind] = useState<WorldbookEntryKind | "all">("all");
  const [moveToolActive, setMoveToolActive] = useState(true);
  const [hideEdges, setHideEdges] = useState(false);
  const [gridSnap, setGridSnap] = useState(false);
  const [canvasMiniMapOpen, setCanvasMiniMapOpen] = useState(false);
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [canvasPanel, setCanvasPanel] = useState<null | "shortcuts" | "history" | "characters">(null);
  const [detailNodeId, setDetailNodeId] = useState<WorkflowNodeId | null>(null);
  const [richTextNodeId, setRichTextNodeId] = useState<WorkflowNodeId | null>(null);
  const [editingTextNodeId, setEditingTextNodeId] = useState<WorkflowNodeId | null>(null);
  const [richTextReturnMode, setRichTextReturnMode] = useState<"inline" | "preview" | null>(null);
  const [composerNodeId, setComposerNodeId] = useState<WorkflowNodeId | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: WorkflowNodeId | null } | null>(null);
  return {
    workflow, setWorkflow, selectedNodeId, setSelectedNodeId, selectedEdgeId, setSelectedEdgeId,
    menuOpen, setMenuOpen, menuAnchorNodeId, setMenuAnchorNodeId, menuPosition, setMenuPosition,
    dragDraft, setDragDraft, resizeDraft, setResizeDraft, panDraft, setPanDraft, banner, setBanner,
    directorDesk, setDirectorDesk, workspaceView, setWorkspaceView, leftOpen, setLeftOpen,
    agentOpen, setAgentOpen, mobileLeftOpen, setMobileLeftOpen, mobileAgentOpen, setMobileAgentOpen,
    worldbook, setWorldbook, worldbookSelectedId, setWorldbookSelectedId, worldbookQuery, setWorldbookQuery,
    worldbookKind, setWorldbookKind, moveToolActive, setMoveToolActive, hideEdges, setHideEdges,
    gridSnap, setGridSnap, canvasMiniMapOpen, setCanvasMiniMapOpen, zoomMenuOpen, setZoomMenuOpen,
    canvasPanel, setCanvasPanel, detailNodeId, setDetailNodeId, richTextNodeId, setRichTextNodeId,
    editingTextNodeId, setEditingTextNodeId, richTextReturnMode, setRichTextReturnMode,
    composerNodeId, setComposerNodeId, contextMenu, setContextMenu,
  };
}

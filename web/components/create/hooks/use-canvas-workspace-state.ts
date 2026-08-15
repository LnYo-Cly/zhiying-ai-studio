import { useEffect, useState } from "react";
import type { WorkflowDocument, WorkflowEdgeId, WorkflowNodeId, WorkflowPoint } from "@/lib/zhiying/workflow-model";
import type { WorldbookDocument, WorldbookEntryKind } from "@/lib/zhiying/worldbook-model";
import type { WorkspaceView } from "@/components/create/workspace-shell";
import type { MarqueeDraft, MultiDragDraft, DirectorDeskState, DragDraft, PanDraft, ResizeDraft  } from "../canvas/canvas-types";

export function useCanvasWorkspaceState(seedWorkflow: WorkflowDocument, seedWorldbook: WorldbookDocument, initialBanner: string) {
  const [workflow, setWorkflow] = useState(seedWorkflow);
  const [selectedNodeId, setSelectedNodeId] = useState<WorkflowNodeId | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<WorkflowEdgeId | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchorNodeId, setMenuAnchorNodeId] = useState<WorkflowNodeId | null>(null);
  const [menuPosition, setMenuPosition] = useState<WorkflowPoint | null>(null);
  const [dragDraft, setDragDraft] = useState<DragDraft | null>(null);
  const [multiDragDraft, setMultiDragDraft] = useState<MultiDragDraft | null>(null);
  const [marqueeDraft, setMarqueeDraft] = useState<MarqueeDraft | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<WorkflowNodeId>>(new Set());
  const [resizeDraft, setResizeDraft] = useState<ResizeDraft | null>(null);
  const [panDraft, setPanDraft] = useState<PanDraft | null>(null);
  const [banner, setBanner] = useState(initialBanner);
  const [directorDesk, setDirectorDesk] = useState<DirectorDeskState | null>(null);
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>("workflow");
  // UI 偏好（面板开合/工具/吸附/隐边）：全局 localStorage 恢复，刷新不丢（视图状态分层）。
  const uiPrefs = readCanvasUiPrefs();
  const [leftOpen, setLeftOpen] = useState(uiPrefs.leftOpen);
  const [agentOpen, setAgentOpen] = useState(uiPrefs.agentOpen);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileAgentOpen, setMobileAgentOpen] = useState(false);
  const [worldbook, setWorldbook] = useState(seedWorldbook);
  const [worldbookSelectedId, setWorldbookSelectedId] = useState<string | null>(null);
  const [worldbookQuery, setWorldbookQuery] = useState("");
  const [worldbookKind, setWorldbookKind] = useState<WorldbookEntryKind | "all">("all");
  // 工具选择是会话态：默认选择工具（Figma 惯例），不持久化——避免用户永久困在抓手
  const [moveToolActive, setMoveToolActive] = useState(false);
  const [hideEdges, setHideEdges] = useState(uiPrefs.hideEdges);
  const [gridSnap, setGridSnap] = useState(uiPrefs.gridSnap);
  const [canvasMiniMapOpen, setCanvasMiniMapOpen] = useState(false);
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [canvasPanel, setCanvasPanel] = useState<null | "shortcuts" | "history" | "characters">(null);
  const [detailNodeId, setDetailNodeId] = useState<WorkflowNodeId | null>(null);
  const [richTextNodeId, setRichTextNodeId] = useState<WorkflowNodeId | null>(null);
  const [editingTextNodeId, setEditingTextNodeId] = useState<WorkflowNodeId | null>(null);
  const [richTextReturnMode, setRichTextReturnMode] = useState<"inline" | "preview" | null>(null);
  const [composerNodeId, setComposerNodeId] = useState<WorkflowNodeId | null>(null);
  // Agent 跟随（LibTV §11.22.4）：双击媒体节点进入；mention 绑定该节点并跟踪单选；ESC 退出。
  const [followNodeId, setFollowNodeId] = useState<WorkflowNodeId | null>(null);
  // 「添加到Chat」一次性注入的多选 mention（跟随态为空时生效）。
  const [agentPresetMentionIds, setAgentPresetMentionIds] = useState<WorkflowNodeId[]>([]);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: WorkflowNodeId | null } | null>(null);
  useEffect(() => {
    try {
      window.localStorage.setItem("zhiying.canvas.ui", JSON.stringify({ leftOpen, agentOpen, hideEdges, gridSnap }));
    } catch {
      // 隐私模式等写入失败：偏好仅本次会话生效
    }
  }, [leftOpen, agentOpen, hideEdges, gridSnap]);

  return {
    workflow, setWorkflow, selectedNodeId, setSelectedNodeId, selectedEdgeId, setSelectedEdgeId,
    menuOpen, setMenuOpen, menuAnchorNodeId, setMenuAnchorNodeId, menuPosition, setMenuPosition,
    dragDraft, setDragDraft, multiDragDraft, setMultiDragDraft, marqueeDraft, setMarqueeDraft, selectedNodeIds, setSelectedNodeIds, resizeDraft, setResizeDraft, panDraft, setPanDraft, banner, setBanner,
    directorDesk, setDirectorDesk, workspaceView, setWorkspaceView, leftOpen, setLeftOpen,
    agentOpen, setAgentOpen, mobileLeftOpen, setMobileLeftOpen, mobileAgentOpen, setMobileAgentOpen,
    worldbook, setWorldbook, worldbookSelectedId, setWorldbookSelectedId, worldbookQuery, setWorldbookQuery,
    worldbookKind, setWorldbookKind, moveToolActive, setMoveToolActive, hideEdges, setHideEdges,
    gridSnap, setGridSnap, canvasMiniMapOpen, setCanvasMiniMapOpen, zoomMenuOpen, setZoomMenuOpen,
    canvasPanel, setCanvasPanel, detailNodeId, setDetailNodeId, richTextNodeId, setRichTextNodeId,
    editingTextNodeId, setEditingTextNodeId, richTextReturnMode, setRichTextReturnMode,
    composerNodeId, setComposerNodeId, followNodeId, setFollowNodeId, agentPresetMentionIds, setAgentPresetMentionIds, contextMenu, setContextMenu,
  };
}


function readCanvasUiPrefs(): { leftOpen: boolean; agentOpen: boolean; hideEdges: boolean; gridSnap: boolean } {
  const fallback = { leftOpen: true, agentOpen: true, hideEdges: false, gridSnap: false };
  try {
    const raw = window.localStorage.getItem("zhiying.canvas.ui");
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<typeof fallback>;
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

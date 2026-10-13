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
  /** #14：banner 附带动作（undo 后提示可重做）。 */
  const [bannerAction, setBannerAction] = useState<null | { kind: "redo"; label: string }>(null);
  const [directorDesk, setDirectorDesk] = useState<DirectorDeskState | null>(null);
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>("workflow");
  // SSR/CSR 同构默认值；localStorage 只在 mount 后恢复，避免水合不匹配。
  // LibTV 语法：首屏即画布，面板按需浮出——默认收起（持久化偏好仍会恢复用户上次状态）。
  const [leftOpen, setLeftOpen] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileAgentOpen, setMobileAgentOpen] = useState(false);
  const [worldbook, setWorldbook] = useState(seedWorldbook);
  const [worldbookSelectedId, setWorldbookSelectedId] = useState<string | null>(null);
  const [worldbookQuery, setWorldbookQuery] = useState("");
  const [worldbookKind, setWorldbookKind] = useState<WorldbookEntryKind | "all">("all");
  // 工具选择是会话态：默认选择工具（Figma 惯例），不持久化——避免用户永久困在抓手
  const [moveToolActive, setMoveToolActive] = useState(false);
  const [hideEdges, setHideEdges] = useState(false);
  const [gridSnap, setGridSnap] = useState(false);
  const [uiPrefsReady, setUiPrefsReady] = useState(false);
  const [canvasMiniMapOpen, setCanvasMiniMapOpen] = useState(true); // P-ux：默认开（Figma/可灵基线）
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [canvasPanel, setCanvasPanel] = useState<null | "shortcuts" | "history">(null);
  const [detailNodeId, setDetailNodeId] = useState<WorkflowNodeId | null>(null);
  const [richTextNodeId, setRichTextNodeId] = useState<WorkflowNodeId | null>(null);
  const [editingTextNodeId, setEditingTextNodeId] = useState<WorkflowNodeId | null>(null);
  const [richTextReturnMode, setRichTextReturnMode] = useState<"inline" | "preview" | null>(null);
  const [composerNodeId, setComposerNodeId] = useState<WorkflowNodeId | null>(null);
  /** 点击节点弹窗（面板类）：契约分派表里「各自有面板」的 kind 走这里。 */
  const [panelNodeId, setPanelNodeId] = useState<WorkflowNodeId | null>(null);
  // Agent 跟随（LibTV §11.22.4）：双击媒体节点进入；mention 绑定该节点并跟踪单选；ESC 退出。
  const [followNodeId, setFollowNodeId] = useState<WorkflowNodeId | null>(null);
  // 「添加到Chat」一次性注入的多选 mention（跟随态为空时生效）。
  const [agentPresetMentionIds, setAgentPresetMentionIds] = useState<WorkflowNodeId[]>([]);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: WorkflowNodeId | null } | null>(null);

  useEffect(() => {
    const prefs = readCanvasUiPrefs();
    setLeftOpen(prefs.leftOpen);
    setAgentOpen(prefs.agentOpen);
    setHideEdges(prefs.hideEdges);
    setGridSnap(prefs.gridSnap);
    setUiPrefsReady(true);
  }, []);

  useEffect(() => {
    if (!uiPrefsReady) return;
    try {
      window.localStorage.setItem("zhiying.canvas.ui", JSON.stringify({ leftOpen, agentOpen, hideEdges, gridSnap }));
    } catch {
      // 隐私模式等写入失败：偏好仅本次会话生效
    }
  }, [uiPrefsReady, leftOpen, agentOpen, hideEdges, gridSnap]);

  // 操作反馈类 banner 定时消退（连接中提示由 connectionDraft 持续覆盖，不受影响）。
  useEffect(() => {
    if (!banner || banner === initialBanner) return;
    const timer = window.setTimeout(() => { setBanner(""); setBannerAction(null); }, 6000);
    return () => window.clearTimeout(timer);
  }, [banner]);

  return {
    workflow, setWorkflow, selectedNodeId, setSelectedNodeId, selectedEdgeId, setSelectedEdgeId,
    menuOpen, setMenuOpen, menuAnchorNodeId, setMenuAnchorNodeId, menuPosition, setMenuPosition,
    dragDraft, setDragDraft, multiDragDraft, setMultiDragDraft, marqueeDraft, setMarqueeDraft, selectedNodeIds, setSelectedNodeIds, resizeDraft, setResizeDraft, panDraft, setPanDraft, banner, setBanner, bannerAction, setBannerAction,
    directorDesk, setDirectorDesk, workspaceView, setWorkspaceView, leftOpen, setLeftOpen,
    agentOpen, setAgentOpen, mobileLeftOpen, setMobileLeftOpen, mobileAgentOpen, setMobileAgentOpen,
    worldbook, setWorldbook, worldbookSelectedId, setWorldbookSelectedId, worldbookQuery, setWorldbookQuery,
    worldbookKind, setWorldbookKind, moveToolActive, setMoveToolActive, hideEdges, setHideEdges,
    gridSnap, setGridSnap, canvasMiniMapOpen, setCanvasMiniMapOpen, zoomMenuOpen, setZoomMenuOpen,
    canvasPanel, setCanvasPanel, detailNodeId, setDetailNodeId, richTextNodeId, setRichTextNodeId,
    editingTextNodeId, setEditingTextNodeId, richTextReturnMode, setRichTextReturnMode,
    composerNodeId, setComposerNodeId, panelNodeId, setPanelNodeId, followNodeId, setFollowNodeId, agentPresetMentionIds, setAgentPresetMentionIds, contextMenu, setContextMenu,
  };
}


function readCanvasUiPrefs(): { leftOpen: boolean; agentOpen: boolean; hideEdges: boolean; gridSnap: boolean } {
  const fallback = { leftOpen: false, agentOpen: false, hideEdges: false, gridSnap: false };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem("zhiying.canvas.ui");
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<typeof fallback>;
    return {
      leftOpen: typeof parsed.leftOpen === "boolean" ? parsed.leftOpen : fallback.leftOpen,
      agentOpen: typeof parsed.agentOpen === "boolean" ? parsed.agentOpen : fallback.agentOpen,
      hideEdges: typeof parsed.hideEdges === "boolean" ? parsed.hideEdges : fallback.hideEdges,
      gridSnap: typeof parsed.gridSnap === "boolean" ? parsed.gridSnap : fallback.gridSnap,
    };
  } catch {
    return fallback;
  }
}

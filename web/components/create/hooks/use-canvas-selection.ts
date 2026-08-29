import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import {
  getTextContentPlainText,
  type WorkflowDocument,
  type WorkflowEdgeId,
  type WorkflowNodeId,
  type WorkflowPoint,
} from "@/lib/zhiying/workflow-model";
import { isLocalComposerNode } from "@/components/canvas/node-local-composer";
import { clamp, isBlankCanvasEvent } from "../canvas/canvas-utils";
import { NODE_MENU_VISUAL_HEIGHT } from "../canvas/canvas-types";

type Args = {
  workflow: WorkflowDocument;
  selectedNodeId: WorkflowNodeId | null;
  canvasViewportRef: MutableRefObject<HTMLDivElement | null>;
  canvasZoomRef: MutableRefObject<number>;
  canvasPanRef: MutableRefObject<{ x: number; y: number }>;
  suppressCanvasClickRef: MutableRefObject<boolean>;
  suppressNodeClickRef: MutableRefObject<boolean>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setSelectedEdgeId: Dispatch<SetStateAction<WorkflowEdgeId | null>>;
  setSelectedNodeIds: Dispatch<SetStateAction<Set<WorkflowNodeId>>>;
  setMenuOpen: (value: boolean) => void;
  setMenuAnchorNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setMenuPosition: Dispatch<SetStateAction<WorkflowPoint | null>>;
  setConnectionDraft: (value: null) => void;
  setConnectionPreview: (value: null) => void;
  setQuickConnect: (value: null) => void;
  setComposerNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  followNodeId: WorkflowNodeId | null;
  setFollowNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setEditingTextNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setDetailNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setRichTextNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setRichTextReturnMode: Dispatch<SetStateAction<"inline" | "preview" | null>>;
  setBanner: (value: string) => void;
  setContextMenu: Dispatch<SetStateAction<{ x: number; y: number; nodeId: WorkflowNodeId | null } | null>>;
  getCanvasPoint: (clientX: number, clientY: number) => WorkflowPoint;
  onClearCanvas: () => void;
  /** #11：缩放适配/定位（右键菜单扩容）。 */
  onFitCanvas?: () => void;
  onLocateNode?: (nodeId: WorkflowNodeId) => void;
  onDuplicateNode: (nodeId: WorkflowNodeId) => void;
  /** 协作 P2：锁定/解锁走 diff 桥广播。 */
  setWorkflowSynced?: import("react").Dispatch<import("react").SetStateAction<import("@/lib/zhiying/workflow-types").WorkflowDocument>>;
  onDeleteNode: (nodeId: WorkflowNodeId) => void;
  onOrganize: () => void;
  onUndo: () => void;
  onRedo: () => void;
  readOnly?: boolean;
};

export function useCanvasSelection({
  workflow,
  selectedNodeId,
  canvasViewportRef,
  canvasZoomRef,
  canvasPanRef,
  suppressCanvasClickRef,
  suppressNodeClickRef,
  setSelectedNodeId,
  setSelectedEdgeId,
  setSelectedNodeIds,
  setMenuOpen,
  setMenuAnchorNodeId,
  setMenuPosition,
  setConnectionDraft,
  setConnectionPreview,
  setQuickConnect,
  setComposerNodeId,
  followNodeId,
  setFollowNodeId,
  setEditingTextNodeId,
  setDetailNodeId,
  setRichTextNodeId,
  setRichTextReturnMode,
  setBanner,
  setContextMenu,
  getCanvasPoint,
  onClearCanvas,
  onDuplicateNode,
  setWorkflowSynced,
  onDeleteNode,
  onOrganize,
  onFitCanvas,
  onLocateNode,
  onUndo,
  onRedo,
  readOnly,
}: Args) {
  // 千节点性能 L0：进入 CanvasStage/WorkflowNodeCard memo 比较路径的回调一律
  // useCallback——裸函数每渲染换身份，等于给所有 memo 判死刑。deps 只含
  // workflow/选中态（真实数据变化）与稳定 setter，banner 消退不再牵连全树。
  const clearWorkspaceSelection = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedNodeIds(new Set());
    setSelectedEdgeId(null);
    setConnectionDraft(null);
    setConnectionPreview(null);
    setQuickConnect(null);
    setMenuOpen(false);
    setMenuAnchorNodeId(null);
    setMenuPosition(null);
    setDetailNodeId(null);
    setRichTextNodeId(null);
    setEditingTextNodeId(null);
    setRichTextReturnMode(null);
    setComposerNodeId(null);
  }, [setSelectedNodeId, setSelectedNodeIds, setSelectedEdgeId, setConnectionDraft, setConnectionPreview, setQuickConnect, setMenuOpen, setMenuAnchorNodeId, setMenuPosition, setDetailNodeId, setRichTextNodeId, setEditingTextNodeId, setRichTextReturnMode, setComposerNodeId]);

  const openMenu = useCallback((anchorNodeId?: WorkflowNodeId | null, position?: WorkflowPoint | null) => {
    if (readOnly) return; // 只读模式：不打开添加节点菜单（双击/工具栏/右键-add 全由此锁）
    const anchor = anchorNodeId === undefined ? selectedNodeId : anchorNodeId;
    const anchorNode = anchor ? workflow.nodes.find((node) => node.id === anchor) : undefined;
    const viewport = canvasViewportRef.current;
    const zoom = canvasZoomRef.current || 1;
    const pan = canvasPanRef.current;
    let resolvedPosition = position ?? null;
    if (viewport) {
      const menuWidth = 236 / zoom;
      const menuHeight = NODE_MENU_VISUAL_HEIGHT / zoom;
      const gutter = 10 / zoom;
      const visibleLeft = -pan.x / zoom + gutter;
      const visibleTop = -pan.y / zoom + gutter;
      const visibleWidth = viewport.clientWidth / zoom;
      const visibleHeight = viewport.clientHeight / zoom;
      const maxX = Math.max(visibleLeft, visibleLeft + visibleWidth - menuWidth - gutter);
      const maxY = Math.max(visibleTop, visibleTop + visibleHeight - menuHeight - gutter);
      if (resolvedPosition) resolvedPosition = { x: clamp(resolvedPosition.x, visibleLeft, maxX), y: clamp(resolvedPosition.y, visibleTop, maxY) };
      else if (anchorNode) {
        const desiredRight = anchorNode.box.x + anchorNode.box.width + 14;
        resolvedPosition = { x: desiredRight <= maxX ? desiredRight : clamp(anchorNode.box.x - menuWidth - 14, visibleLeft, maxX), y: clamp(anchorNode.box.y - 12, visibleTop, maxY) };
      }
    }
    setMenuAnchorNodeId(anchor ?? null);
    setMenuPosition(resolvedPosition);
    setMenuOpen(true);
    if (anchor) {
      setSelectedNodeId(anchor);
      setSelectedEdgeId(null);
    }
  }, [readOnly, workflow, selectedNodeId, canvasViewportRef, canvasZoomRef, canvasPanRef, setMenuAnchorNodeId, setMenuPosition, setMenuOpen, setSelectedNodeId, setSelectedEdgeId]);

  const selectNode = useCallback((nodeId: WorkflowNodeId, additive?: boolean) => {
    if (suppressNodeClickRef.current) {
      suppressNodeClickRef.current = false;
      return;
    }
    const node = workflow.nodes.find((item) => item.id === nodeId);
    if (additive) {
      // ComfyUI 基线：Shift/Ctrl+点击 加选/切选（toggle），不清已有选区
      setSelectedNodeIds((current) => {
        const next = new Set(current);
        if (next.has(nodeId)) { next.delete(nodeId); } else { next.add(nodeId); }
        return next;
      });
      setSelectedNodeId((current) => current === nodeId ? null : nodeId);
      setSelectedEdgeId(null);
      setMenuOpen(false);
      return;
    }
    setSelectedNodeId(nodeId);
    setSelectedNodeIds(new Set([nodeId]));
    // 跟随态下单选切换即换绑 mention（LibTV §11.22.4 live：mention 跟踪当前单选）。
    if (followNodeId && followNodeId !== nodeId) setFollowNodeId(nodeId);
    setSelectedEdgeId(null);
    setMenuOpen(false);
    setEditingTextNodeId((current) => current && current !== nodeId ? null : current);
    // LibTV §11.9：点击只选中；Composer 只对「无内容」节点弹出。文本已有该判断，
    // 图片/视频/音频此前漏了——有内容的媒体节点点击也弹 660px Composer，
    // 表现为「节点一点就变宽」。媒体内容态点击走内容工具条（裁剪/高清/变体）。
    const nodeHasContent = node
      ? node.kind === "text"
        ? Boolean(getTextContentPlainText(node.content?.kind === "text" ? node.content : undefined).trim())
        : node.kind === "image"
          ? Boolean(node.content?.kind === "image" && (node.content.url || node.content.base64 || node.content.urls?.length) || node.preview.assets?.length)
          : node.kind === "video"
            ? Boolean(node.content?.kind === "video" && node.content.videoUrl || node.preview.assets?.length)
            : node.kind === "audio"
              ? Boolean(node.content?.kind === "audio" && (node.content.audioUrl || node.content.base64) || node.preview.assets?.length)
              : false
      : false;
    const shouldShowComposer = Boolean(node && node.status !== "generating" && isLocalComposerNode(node) && !nodeHasContent);
    setComposerNodeId(shouldShowComposer ? nodeId : null);
  }, [workflow, followNodeId, suppressNodeClickRef, setSelectedNodeId, setSelectedNodeIds, setSelectedEdgeId, setMenuOpen, setEditingTextNodeId, setComposerNodeId, setFollowNodeId]);

  const selectEdge = useCallback((edgeId: WorkflowEdgeId) => {
    setSelectedEdgeId(edgeId);
    setSelectedNodeId(null);
    setSelectedNodeIds(new Set());
    setMenuOpen(false);
  }, [setSelectedEdgeId, setSelectedNodeId, setSelectedNodeIds, setMenuOpen]);

  const handleBackgroundClick = useCallback((event: React.MouseEvent<HTMLElement>) => {
    if (suppressCanvasClickRef.current) {
      suppressCanvasClickRef.current = false;
      return;
    }
    if (!isBlankCanvasEvent(event)) return;
    clearWorkspaceSelection();
  }, [suppressCanvasClickRef, clearWorkspaceSelection]);

  const handleCanvasContextMenu = useCallback((event: React.MouseEvent<HTMLElement>) => {
    event.preventDefault();
    const nodeEl = (event.target as HTMLElement).closest("[data-node-card]");
    const nodeId = nodeEl?.getAttribute("data-node-id") as WorkflowNodeId | null;
    setContextMenu({ x: event.clientX, y: event.clientY, nodeId });
  }, [setContextMenu]);

  const handleCanvasDoubleClick = useCallback((event: React.MouseEvent<HTMLElement>) => {
    if (!isBlankCanvasEvent(event)) return;
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setConnectionDraft(null);
    setConnectionPreview(null);
    openMenu(null, getCanvasPoint(event.clientX, event.clientY));
    setBanner("已从空白画布打开节点菜单。");
  }, [clearWorkspaceSelection, openMenu, setConnectionDraft, setConnectionPreview, setBanner, setSelectedNodeId, setSelectedEdgeId, getCanvasPoint]);

  const openToolbarMenu = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    openMenu(selectedNodeId, getCanvasPoint(rect.left, rect.top - NODE_MENU_VISUAL_HEIGHT - 8));
  }, [openMenu, selectedNodeId, getCanvasPoint]);

  function handleContextAction(action: string, nodeId: WorkflowNodeId | null) {
    if (action === "fit") return onOrganize();
    if (action === "zoomfit") return onFitCanvas?.();
    if (action === "locate" && nodeId) { setSelectedNodeId(nodeId); onLocateNode?.(nodeId); return; }
    if (action === "clear") return onClearCanvas();
    if (action === "duplicate" && nodeId) return onDuplicateNode(nodeId);
    if (action === "lock" && nodeId && setWorkflowSynced) {
      const locked = workflow.nodes.find((node) => node.id === nodeId)?.locked ?? false;
      setWorkflowSynced((current) => ({ ...current, updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => node.id === nodeId ? { ...node, locked: !locked } : node) }));
      return;
    }
    if (action === "delete" && nodeId) return onDeleteNode(nodeId);
    if (action === "undo") return onUndo();
    if (action === "redo") return onRedo();
    if (action === "expand" && nodeId) {
      setSelectedNodeId(nodeId);
      setDetailNodeId(nodeId);
    }
  }

  return { clearWorkspaceSelection, openMenu, selectNode, selectEdge, handleBackgroundClick, handleCanvasContextMenu, handleCanvasDoubleClick, openToolbarMenu, handleContextAction };
}

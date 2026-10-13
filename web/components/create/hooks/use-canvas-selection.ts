import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import {
  type WorkflowDocument,
  type WorkflowEdgeId,
  type WorkflowNodeId,
  type WorkflowPoint,
} from "@/lib/zhiying/workflow-model";
import { emitContainerOp, isContainerNode, reconcileContainerState } from "@/lib/zhiying/container-ops";
import { clamp, isBlankCanvasEvent } from "../canvas/canvas-utils";
import { NODE_MENU_VISUAL_HEIGHT } from "../canvas/canvas-types";
import { getTextPreview, isCanvasComposerNode } from "@/components/canvas/node-local-composer-types";
import { requestCharacterStudio } from "@/components/canvas/character-studio/character-studio-dialog";
import { isPanelDialogKind } from "@/components/canvas/node-panel-registry";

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
  /** 面板类节点（分派表「各自有面板」）的点击弹窗目标。 */
  setPanelNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  /** 当前面板弹窗目标（保留配置面板行为需要读它）。 */
  panelNodeId: WorkflowNodeId | null;
  followNodeId: WorkflowNodeId | null;
  setFollowNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setEditingTextNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setDetailNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setRichTextNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setRichTextReturnMode: Dispatch<SetStateAction<"inline" | "preview" | null>>;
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
  setPanelNodeId,
  panelNodeId,
  followNodeId,
  setFollowNodeId,
  setEditingTextNodeId,
  setDetailNodeId,
  setRichTextNodeId,
  setRichTextReturnMode,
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
  // 容器对账（frame 背板/文件夹）：任意工作流提交后按 prev/next 两帧对比，
  // 把「拖入归属 / 容器位移随动 / 失效引用清理 / 展开容器自适应外扩」一次收齐。
  // 各手势路径（单拖/多拖/对齐/微移）不必各自接容器逻辑；对账不推快照——
  // 它折叠进触发它的那条用户操作的撤销记录里（快照在拖拽起始/命令入口已推）。
  const prevWorkflowRef = useRef<WorkflowDocument | null>(null);
  useEffect(() => {
    const prev = prevWorkflowRef.current;
    prevWorkflowRef.current = workflow;
    if (!prev || prev === workflow || !setWorkflowSynced) return;
    const reconciled = reconcileContainerState(prev, workflow);
    // 函数式 + 同帧守卫：本帧与更晚提交之间若插入了新状态，对账结果只在自己那帧上落，
    // 不覆写别人（丢失更新防的是丢节点，不是丢容器标记）。
    if (reconciled !== workflow) setWorkflowSynced((current) => (current === workflow ? reconciled : current));
  }, [workflow, setWorkflowSynced]);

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
    setPanelNodeId(null);
  }, [setSelectedNodeId, setSelectedNodeIds, setSelectedEdgeId, setConnectionDraft, setConnectionPreview, setQuickConnect, setMenuOpen, setMenuAnchorNodeId, setMenuPosition, setDetailNodeId, setRichTextNodeId, setEditingTextNodeId, setRichTextReturnMode, setComposerNodeId, setPanelNodeId]);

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
    // 文本节点一律开 composer（dialog 形态，dec_3FDF62EE5B9398C7615C2F1766）；
    // 其他可创作节点仍在节点下显示 Composer；已有内容的非文本节点保持预览。
    const hasTextContent = node?.kind === "text" ? Boolean(getTextPreview(node).trim()) : false;
    const shouldShowComposer = isCanvasComposerNode(node) && (node?.kind === "text" || !hasTextContent);
    // 影策对齐（project.tsx:1164）：正在编辑配置节点时，选中参考媒体（及非文本节点）
    // 保留配置面板，避免点一下图片配置就「返回/消失」。影策只有一个弹窗槽位，保留
    // config 即意味着不再打开该媒体自己的面板——我方 composer 与面板是两个弹窗，
    // 故此处必须同时抑制 composer，否则会两个弹窗并存。
    const panelKind = panelNodeId ? workflow.nodes.find((item) => item.id === panelNodeId)?.kind : undefined;
    const keepConfigPanel = panelKind === "config" && node?.kind !== "text";
    setComposerNodeId(keepConfigPanel ? null : shouldShowComposer ? nodeId : null);
    // 分派表「各自有面板」的 kind：单击开面板弹窗（与 composer 互斥，二者不同时弹）。
    setPanelNodeId(keepConfigPanel ? panelNodeId : !shouldShowComposer && isPanelDialogKind(node?.kind) ? nodeId : null);
  }, [workflow, followNodeId, suppressNodeClickRef, setSelectedNodeId, setSelectedNodeIds, setSelectedEdgeId, setMenuOpen, setEditingTextNodeId, setComposerNodeId, setPanelNodeId, panelNodeId, setFollowNodeId]);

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
    // data-container-card：折叠容器覆盖层（不带 data-node-card，避让拖拽 DOM 直写），
    // 右键同样落到容器节点的上下文菜单。
    const nodeEl = (event.target as HTMLElement).closest("[data-node-card],[data-container-card]");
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
  }, [clearWorkspaceSelection, openMenu, setConnectionDraft, setConnectionPreview, setSelectedNodeId, setSelectedEdgeId, getCanvasPoint]);

  const openToolbarMenu = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    openMenu(selectedNodeId, getCanvasPoint(rect.left, rect.top - NODE_MENU_VISUAL_HEIGHT - 8));
  }, [openMenu, selectedNodeId, getCanvasPoint]);

  function handleContextAction(action: string, nodeId: WorkflowNodeId | null) {
    if (action === "fit") return onOrganize();
    if (action === "zoomfit") return onFitCanvas?.();
    if (action === "locate" && nodeId) { setSelectedNodeId(nodeId); onLocateNode?.(nodeId); return; }
    if (action === "clear") return onClearCanvas();
    if (action === "duplicate" && nodeId) {
      // 容器复制走容器通道（连子节点与内部边）；普通节点维持既有副本链路。
      const target = workflow.nodes.find((node) => node.id === nodeId);
      if (target && isContainerNode(target)) return emitContainerOp({ action: "duplicate", nodeIds: [nodeId] });
      return onDuplicateNode(nodeId);
    }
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
    // 角色卡「造型工作室」：开详情抽屉 + 信标通知 CharacterPanel 直开工作室（面板未挂载则挂起待消费）。
    if (action === "studio" && nodeId) {
      setSelectedNodeId(nodeId);
      setDetailNodeId(nodeId);
      requestCharacterStudio(nodeId);
    }
  }

  return { clearWorkspaceSelection, openMenu, selectNode, selectEdge, handleBackgroundClick, handleCanvasContextMenu, handleCanvasDoubleClick, openToolbarMenu, handleContextAction };
}

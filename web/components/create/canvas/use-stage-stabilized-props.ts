"use client";

import { useCallback, useMemo, type Dispatch, type SetStateAction } from "react";
import type { ConnectionDraft, ConnectionPreview, DragDraft, MultiDragDraft, QuickConnectRequest, ResizeDraft } from "./canvas-types";
import { marqueeRectFor } from "./canvas-viewport-utils";
import { getNodeTitle } from "./director-desk-utils";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { MarqueeDraft } from "./canvas-types";

type Args = {
  workflow: WorkflowDocument;
  canvasViewportRef: { current: HTMLDivElement | null };
  marqueeDraft: MarqueeDraft | null;
  dragDraft: DragDraft | null;
  multiDragDraft: MultiDragDraft | null;
  resizeDraft: ResizeDraft | null;
  setMenuOpen: Dispatch<SetStateAction<boolean>>;
  setQuickConnect: Dispatch<SetStateAction<QuickConnectRequest | null>>;
  quickConnectOpenedAtRef: { current: number };
  setConnectionDraft: Dispatch<SetStateAction<ConnectionDraft | null>>;
  setConnectionPreview: Dispatch<SetStateAction<ConnectionPreview | null>>;
  setBanner: (value: string) => void;
};

/** Stage props 稳定化（千节点性能 L0，压 workspace-view 行数）：内联闭包/裸字面量
 *  每次渲染换身份会让 CanvasStage 的 memo 永远失效——banner 消退也全树重渲。 */
export function useStageStabilizedProps({ workflow, canvasViewportRef, marqueeDraft, dragDraft, multiDragDraft, resizeDraft, setMenuOpen, setQuickConnect, quickConnectOpenedAtRef, setConnectionDraft, setConnectionPreview, setBanner }: Args) {
  const stageMarqueeRect = useMemo(() => marqueeRectFor(canvasViewportRef, marqueeDraft), [marqueeDraft]);
  const stageGroups = useMemo(() => workflow.groups ?? [], [workflow.groups]);
  const stageGetNodeTitle = useCallback((nodeId: WorkflowNodeId) => getNodeTitle(workflow, nodeId), [workflow]);
  const handleCloseMenu = useCallback(() => setMenuOpen(false), [setMenuOpen]);
  // 快连面板打开 350ms 内的关闭一律忽略：拖放手势的 trailing click 会被端口按钮的
  // 指针捕获重定向到按钮（面板外），Base UI 当外部按下直接关面板——实测面板挂载后
  // ~80ms 即被该 click 关掉（"拖到空白什么都不弹"的根因）。真用户操作不可能这么快。
  const handleCloseQuickConnect = useCallback(() => { if (Date.now() - quickConnectOpenedAtRef.current < 350) return; setQuickConnect(null); setConnectionDraft(null); setConnectionPreview(null); setBanner("已取消快速连接。"); }, [setQuickConnect, setConnectionDraft, setConnectionPreview, setBanner]);
  // 视口裁剪的拖拽豁免集：拖拽/多选拖/resize 中的节点不参与裁剪，
  // 保住 DOM 直写路径（卡片 transform、邻接边的 d 属性）的写入目标。
  const stageDragExemptIds = useMemo(() => {
    const ids = new Set<WorkflowNodeId>();
    if (dragDraft) ids.add(dragDraft.nodeId);
    if (resizeDraft) ids.add(resizeDraft.nodeId);
    for (const id of multiDragDraft?.nodeIds ?? []) ids.add(id);
    return ids;
  }, [dragDraft, multiDragDraft, resizeDraft]);
  return { stageMarqueeRect, stageGroups, stageGetNodeTitle, handleCloseMenu, handleCloseQuickConnect, stageDragExemptIds };
}

"use client";

import { useMemo } from "react";

import { CanvasContextMenu } from "@/components/canvas/canvas-context-menu";
import { getStoredUser } from "@/lib/auth/auth-client";
import type { WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { canClaimShotNode, dispatchShotClaimPatch, readShotClaim, takeShotClaimPatch } from "@/lib/zhiying/shot-claim";
import { canvasContextMenuItems } from "./canvas-context-menu-items";

/** 连线态识别：contextMenu 状态机只携带 nodeId（事件侧归 use-canvas-selection），
 *  此处对菜单锚点做一次 DOM 命中——命中连线路径即返回 edgeId。 */
export function resolveEdgeContextTarget(x: number, y: number): string | null {
  const hit = document.elementFromPoint?.(x, y)?.closest("[data-edge-id]");
  if (!hit) return null;
  return hit.getAttribute("data-edge-id");
}

/** 画布右键菜单浮层（从 canvas-workspace-view 拆出：视图贴 300 行门禁）。 */
export function CanvasContextMenuLayer({ contextMenu, canUndo, canRedo, onUndo, onRedo, onAdd, onUpload, onOpenAssets, onDeleteEdge, onReconnectEdge, onContextAction, onClose, nodeLocked, nodeKind, resolveNode }: {
  contextMenu: { x: number; y: number; nodeId: string | null } | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onAdd: (x: number, y: number) => void;
  onUpload: () => void;
  /** 「从素材库插入」：与工具栏素材库同一入口。 */
  onOpenAssets: () => void;
  /** 连线删除：复用 deleteEdgeById（内含撤销快照与选中态清理）。 */
  onDeleteEdge: (edgeId: string) => void;
  /** 连线重连：中点按钮已随对齐撤掉，能力收进右键菜单；只读时不传。 */
  onReconnectEdge?: (edgeId: string) => void;
  onContextAction: (action: string, nodeId: string | null) => void;
  onClose: () => void;
  /** 协作 P2：目标节点是否锁定（锁定/解锁菜单项文案）。 */
  nodeLocked: (nodeId: string) => boolean | undefined;
  /** 类型化菜单项需要节点 kind（如 director → 打开 3D 导演台、character → 造型工作室）。 */
  nodeKind?: (nodeId: string) => string | undefined;
  /** C4 镜头认领：按 nodeId 取节点（认领态与可认领性判定），不传则不显示认领项。 */
  resolveNode?: (nodeId: string) => WorkflowNode | undefined;
}) {
  // 钉在 contextMenu 对象上：只在菜单打开瞬间采样锚点，菜单本身覆盖该点后的重渲染不漂移。
  const edgeId = useMemo(
    () => (contextMenu && !contextMenu.nodeId ? resolveEdgeContextTarget(contextMenu.x, contextMenu.y) : null),
    [contextMenu],
  );
  if (!contextMenu) return null;
  const targetNode = contextMenu.nodeId ? resolveNode?.(contextMenu.nodeId) : undefined;
  const claim = readShotClaim(targetNode);
  const user = getStoredUser();
  const nodeId = contextMenu.nodeId as WorkflowNodeId | null;
  const patchClaim = (patch: Parameters<typeof dispatchShotClaimPatch>[1]) => {
    if (nodeId) dispatchShotClaimPatch(nodeId, patch);
  };
  return (
    <CanvasContextMenu
      x={contextMenu.x}
      y={contextMenu.y}
      items={canvasContextMenuItems({
        nodeId: contextMenu.nodeId,
        edgeId,
        edgeReconnectable: Boolean(onReconnectEdge),
        canUndo,
        canRedo,
        nodeLocked: contextMenu.nodeId ? nodeLocked(contextMenu.nodeId) : false,
        nodeKind: contextMenu.nodeId ? nodeKind?.(contextMenu.nodeId) : undefined,
        // 无登录身份时不给认领入口：认领/取消都要落到具体成员（本地夹具的故事板走宿主默认操作者）。
        canClaimShot: Boolean(user) && canClaimShotNode(targetNode),
        shotHasAssignee: Boolean(claim?.assigneeId),
        shotClaimedByMe: Boolean(user && claim?.assigneeId === user.userId),
      })}
      onSelect={(action) => {
        if (action === "claim-shot" && user) patchClaim(takeShotClaimPatch(claim, user));
        else if (action === "unclaim-shot") patchClaim({ assigneeId: null, assigneeName: null });
        else if (action === "edge-delete" && edgeId) onDeleteEdge(edgeId);
        else if (action === "edge-reconnect" && edgeId) onReconnectEdge?.(edgeId);
        else if (action === "assets") onOpenAssets();
        else if (action === "undo") onUndo();
        else if (action === "redo") onRedo();
        else if (action === "add") onAdd(contextMenu.x, contextMenu.y);
        else if (action === "upload") onUpload();
        else onContextAction(action, contextMenu.nodeId);
      }}
      onClose={onClose}
    />
  );
}

"use client";

import { CanvasContextMenu } from "@/components/canvas/canvas-context-menu";
import { canvasContextMenuItems } from "./canvas-context-menu-items";

/** 画布右键菜单浮层（从 canvas-workspace-view 拆出：视图贴 300 行门禁）。 */
export function CanvasContextMenuLayer({ contextMenu, canUndo, canRedo, onUndo, onRedo, onAdd, onUpload, onContextAction, onClose, nodeLocked, nodeKindOf }: {
  contextMenu: { x: number; y: number; nodeId: string | null } | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onAdd: (x: number, y: number) => void;
  onUpload: () => void;
  onContextAction: (action: string, nodeId: string | null) => void;
  onClose: () => void;
  /** 协作 P2：目标节点是否锁定（锁定/解锁菜单项文案）。 */
  nodeLocked: (nodeId: string) => boolean | undefined;
  /** 目标节点 kind（角色节点右键挂「造型工作室」）。 */
  nodeKindOf?: (nodeId: string) => string | undefined;
}) {
  if (!contextMenu) return null;
  return (
    <CanvasContextMenu
      x={contextMenu.x}
      y={contextMenu.y}
      items={canvasContextMenuItems({ nodeId: contextMenu.nodeId, canUndo, canRedo, nodeLocked: contextMenu.nodeId ? nodeLocked(contextMenu.nodeId) : false, nodeKind: contextMenu.nodeId ? nodeKindOf?.(contextMenu.nodeId) : undefined })}
      onSelect={(action) => {
        if (action === "undo") onUndo();
        else if (action === "redo") onRedo();
        else if (action === "add") onAdd(contextMenu.x, contextMenu.y);
        else if (action === "upload") onUpload();
        else onContextAction(action, contextMenu.nodeId);
      }}
      onClose={onClose}
    />
  );
}

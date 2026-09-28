import { Clapperboard, Copy, Crosshair, Lock, LockOpen, Maximize2, Pencil, Plus, Redo2, Trash2, Undo2, Upload, Wand2, type LucideIcon } from "lucide-react";

const SEP = { label: "", separator: true } as const;

export function canvasContextMenuItems(input: {
  nodeId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  nodeLocked?: boolean;
  /** 节点 kind 供类型化入口分派（如导演台节点的「打开 3D 导演台」）。 */
  nodeKind?: string;
}): Array<{ id: string; label: string; icon?: LucideIcon; hint?: string; destructive?: boolean; separator?: boolean; disabled?: boolean }> {
  if (input.nodeId) {
    return [
      ...(input.nodeKind === "director" ? [{ id: "open-director", label: "打开 3D 导演台", icon: Clapperboard }] : []),
      { id: "expand", label: "打开详细编辑", icon: Pencil },
      { id: "duplicate", label: "复制节点", icon: Copy },
      { id: "lock", label: input.nodeLocked ? "解锁节点" : "锁定节点", icon: input.nodeLocked ? LockOpen : Lock },
      { id: "locate", label: "定位到此节点", icon: Crosshair },
      { ...SEP, id: "sep1" },
      { id: "delete", label: "删除节点", icon: Trash2, destructive: true },
    ];
  }
  return [
    { id: "upload", label: "上传", icon: Upload },
    { id: "add", label: "添加节点", icon: Plus },
    { ...SEP, id: "sep0" },
    { id: "undo", label: "撤销", icon: Undo2, hint: "⌘Z", disabled: !input.canUndo },
    { id: "redo", label: "重做", icon: Redo2, hint: "⇧⌘Z", disabled: !input.canRedo },
    { ...SEP, id: "sep1" },
    { id: "fit", label: "整理画布", icon: Wand2, hint: "0" },
    { id: "zoomfit", label: "缩放适配", icon: Maximize2, hint: "⇧1" },
    { ...SEP, id: "sep2" },
    { id: "clear", label: "清空画布", icon: Trash2, destructive: true },
  ];
}

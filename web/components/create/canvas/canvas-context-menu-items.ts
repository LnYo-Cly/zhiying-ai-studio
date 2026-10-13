import { Clapperboard, Copy, Crosshair, FolderOpen, Lock, LockOpen, Maximize2, Pencil, Plus, Redo2, Sparkles, Trash2, Undo2, Upload, Wand2, type LucideIcon } from "lucide-react";
import { formatShortcut } from "@/lib/zhiying/format-shortcut";
import { isRetiredNodeKind } from "@/lib/zhiying/workflow-model";

const SEP = { label: "", separator: true } as const;

export function canvasContextMenuItems(input: {
  nodeId: string | null;
  /** 连线右键命中（影策三态之一）；与 nodeId 互斥——事件目标只可能是其一。 */
  edgeId?: string | null;
  /** 边 mid 控件已随对齐撤掉：重连能力收进右键菜单，非只读时可见。 */
  edgeReconnectable?: boolean;
  canUndo: boolean;
  canRedo: boolean;
  nodeLocked?: boolean;
  /** 节点 kind 供类型化入口分派（如导演台节点的「打开 3D 导演台」、角色节点的「造型工作室」）。 */
  nodeKind?: string;
}): Array<{ id: string; label: string; icon?: LucideIcon; hint?: string; destructive?: boolean; separator?: boolean; disabled?: boolean }> {
  if (input.nodeId) {
    // 退役节点（已停用卡）：只留定位与删除——编辑/复制/锁定对它无意义。
    if (input.nodeKind && isRetiredNodeKind(input.nodeKind)) {
      return [
        { id: "locate", label: "定位到此节点", icon: Crosshair },
        { ...SEP, id: "sep1" },
        { id: "delete", label: "删除节点", icon: Trash2, destructive: true },
      ];
    }
    return [
      ...(input.nodeKind === "director" ? [{ id: "open-director", label: "打开 3D 导演台", icon: Clapperboard }] : []),
      { id: "expand", label: "打开详细编辑", icon: Pencil },
      ...(input.nodeKind === "character" ? [{ id: "studio", label: "造型工作室", icon: Sparkles }] : []),
      { id: "duplicate", label: "复制节点", icon: Copy },
      { id: "lock", label: input.nodeLocked ? "解锁节点" : "锁定节点", icon: input.nodeLocked ? LockOpen : Lock },
      { id: "locate", label: "定位到此节点", icon: Crosshair },
      { ...SEP, id: "sep1" },
      { id: "delete", label: "删除节点", icon: Trash2, destructive: true },
    ];
  }
  // 连线态：删除 + 重连（中点按钮已随对齐撤掉，重连能力收进右键菜单；只读时隐藏）。
  if (input.edgeId) {
    return [
      ...(input.edgeReconnectable ? [{ id: "edge-reconnect", label: "重连边", icon: Redo2 }] : []),
      { id: "edge-delete", label: "删除连接", icon: Trash2, destructive: true },
    ];
  }
  return [
    { id: "upload", label: "上传", icon: Upload },
    { id: "add", label: "添加节点", icon: Plus },
    { id: "assets", label: "从素材库插入", icon: FolderOpen },
    { ...SEP, id: "sep0" },
    { id: "undo", label: "撤销", icon: Undo2, hint: formatShortcut("⌘Z"), disabled: !input.canUndo },
    { id: "redo", label: "重做", icon: Redo2, hint: formatShortcut("⇧⌘Z"), disabled: !input.canRedo },
    { ...SEP, id: "sep1" },
    // hint 取真实键位（use-canvas-keyboard）：整理画布 Alt+Shift+F、缩放适配 Ctrl/Cmd+2。
    { id: "fit", label: "整理画布", icon: Wand2, hint: formatShortcut("⌥⇧F") },
    { id: "zoomfit", label: "缩放适配", icon: Maximize2, hint: formatShortcut("⌘2") },
    { ...SEP, id: "sep2" },
    { id: "clear", label: "清空画布", icon: Trash2, destructive: true },
  ];
}

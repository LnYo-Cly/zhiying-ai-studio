import { Clapperboard, Copy, Crosshair, Lock, LockOpen, Maximize2, Pencil, Plus, Redo2, Sparkles, Trash2, Undo2, Upload, Wand2, type LucideIcon } from "lucide-react";
import { formatShortcut } from "@/lib/zhiying/format-shortcut";
import { isRetiredNodeKind } from "@/lib/zhiying/workflow-model";

const SEP = { label: "", separator: true } as const;

export function canvasContextMenuItems(input: {
  nodeId: string | null;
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
  return [
    { id: "upload", label: "上传", icon: Upload },
    { id: "add", label: "添加节点", icon: Plus },
    { ...SEP, id: "sep0" },
    { id: "undo", label: "撤销", icon: Undo2, hint: formatShortcut("⌘Z"), disabled: !input.canUndo },
    { id: "redo", label: "重做", icon: Redo2, hint: formatShortcut("⇧⌘Z"), disabled: !input.canRedo },
    { ...SEP, id: "sep1" },
    // 整理画布实际快捷键是 Alt+Shift+F（另有 "0" 键兜底，见 use-canvas-keyboard 与快捷键面板）；
    // hint 直接写 "0" 在菜单里渲成游离字符（D5）。
    { id: "fit", label: "整理画布", icon: Wand2, hint: formatShortcut("⌥⇧F") },
    { id: "zoomfit", label: "缩放适配", icon: Maximize2, hint: formatShortcut("⇧1") },
    { ...SEP, id: "sep2" },
    { id: "clear", label: "清空画布", icon: Trash2, destructive: true },
  ];
}

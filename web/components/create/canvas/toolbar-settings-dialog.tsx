"use client";

import { GripVertical, RotateCcw } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import type { ToolbarToolId } from "../hooks/use-toolbar-prefs";
import { TOOLBAR_TOOL_META } from "./canvas-toolbar-items";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";

type SettingsItem = { id: ToolbarToolId; visible: boolean };

/**
 * 工具栏设置（对照影策 ToolbarSettingsModal 重实现）。
 * 卡片网格：手柄拖拽排序 + 开关显隐，改动即时落盘；恢复默认一键还原。
 */
export function ToolbarSettingsDialog({ open, onClose, order, hidden, onOrderChange, onHiddenChange, onReset }: {
  open: boolean;
  onClose: () => void;
  order: ToolbarToolId[];
  hidden: ToolbarToolId[];
  onOrderChange: (order: ToolbarToolId[]) => void;
  onHiddenChange: (hidden: ToolbarToolId[]) => void;
  onReset: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const [items, setItems] = useState<SettingsItem[]>([]);
  const [draggedId, setDraggedId] = useState<ToolbarToolId | null>(null);
  const dragSourceRef = useRef<ToolbarToolId | null>(null);
  const dragTargetRef = useRef<ToolbarToolId | null>(null);
  const visibleCount = items.filter((item) => item.visible).length;

  useEffect(() => {
    if (!open) return;
    const hiddenSet = new Set(hidden);
    setItems(order.map((id) => ({ id, visible: !hiddenSet.has(id) })));
  }, [open, order, hidden]);

  const handleDragStart = (id: ToolbarToolId) => {
    dragSourceRef.current = id;
    dragTargetRef.current = id;
    setDraggedId(id);
  };
  const handleDragEnter = (targetId: ToolbarToolId) => {
    const sourceId = dragSourceRef.current;
    if (!sourceId || dragTargetRef.current === targetId) return;
    dragTargetRef.current = targetId;
    setItems((current) => {
      const from = current.findIndex((item) => item.id === sourceId);
      const to = current.findIndex((item) => item.id === targetId);
      if (from < 0 || to < 0) return current;
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      onOrderChange(next.map((item) => item.id));
      return next;
    });
  };
  const handleDragEnd = () => {
    dragSourceRef.current = null;
    dragTargetRef.current = null;
    setDraggedId(null);
  };
  const handleToggle = (id: ToolbarToolId, visible: boolean) => {
    setItems((current) => {
      const next = current.map((item) => (item.id === id ? { ...item, visible } : item));
      onHiddenChange(next.filter((item) => !item.visible).map((item) => item.id));
      return next;
    });
  };
  const handleReset = () => {
    onReset();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent aria-label="工具栏设置" data-toolbar-settings className="max-w-[720px] p-0 sm:max-w-[720px]">
        <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-5">
          <div className="min-w-0">
            <DialogTitle className="text-[15px] font-semibold leading-none">工具栏设置</DialogTitle>
            <p className="mt-2 text-xs leading-none text-ink-muted">拖动调整顺序，关闭不常用入口</p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-1">
          <span className="text-xs font-medium text-ink-muted">已显示 {visibleCount}/{items.length}</span>
          <button
            type="button"
            onClick={handleReset}
            aria-label="恢复默认工具栏设置"
            className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-ink-muted transition hover:bg-surface-hover"
          >
            <RotateCcw className="size-3" />
            恢复默认
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 px-5 pb-5 pt-2 md:grid-cols-5" aria-label="主工具栏顺序">
          {items.map((item) => {
            const meta = TOOLBAR_TOOL_META[item.id];
            return (
              <motion.div
                key={item.id}
                layout={!reducedMotion}
                data-toolbar-setting-item={item.id}
                onDragEnter={() => handleDragEnter(item.id)}
                onDragOver={(event) => event.preventDefault()}
                className={`flex h-24 min-w-0 flex-col rounded-xl border border-line-soft bg-surface-node p-3 transition-opacity ${item.visible ? "" : "opacity-50"} ${draggedId === item.id ? "opacity-40" : ""}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    draggable
                    aria-label={`拖动调整${meta.label}顺序`}
                    className="grid size-6 cursor-grab touch-none place-items-center rounded-md text-ink-floor opacity-60 transition hover:opacity-100 active:cursor-grabbing"
                    onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; handleDragStart(item.id); }}
                    onDragEnd={handleDragEnd}
                  >
                    <GripVertical className="size-4" />
                  </button>
                  <Switch checked={item.visible} onCheckedChange={(checked) => handleToggle(item.id, checked)} aria-label={`${item.visible ? "隐藏" : "显示"}${meta.label}`} />
                </div>
                <div className="mt-auto flex min-w-0 flex-col items-center gap-1">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-hover text-ink-muted">
                    <meta.Icon className="size-4" />
                  </span>
                  <span className="max-w-full truncate text-xs font-medium leading-5 text-ink-soft" title={meta.label}>{meta.label}</span>
                </div>
              </motion.div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

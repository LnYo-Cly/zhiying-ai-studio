"use client";

import { useCallback, useEffect, useState } from "react";
import { RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";
import {
  createSceneClearUndo,
  createShotDeleteUndo,
  restoreShotUndo,
  type ShotUndoRecord,
} from "./script-undo";

/** 复用型删镜撤销栈：ShotsTab 与 ScriptNodeLeaf 共用，支持多步连续撤销。 */
export function useShotDeleteUndo(
  content: ScriptNodeContentV2,
  onRestore?: (restored: ScriptNodeContentV2) => void,
) {
  const [stack, setStack] = useState<ShotUndoRecord[]>([]);
  const recordDelete = useCallback((sceneId: string, shotId: string) => {
    const res = createShotDeleteUndo(content, sceneId, shotId);
    if (res) setStack((prev) => [...prev.slice(-9), res.record]);
    return res;
  }, [content]);
  const recordClear = useCallback((sceneId: string) => {
    const res = createSceneClearUndo(content, sceneId);
    if (res) setStack((prev) => [...prev.slice(-9), res.record]);
    return res;
  }, [content]);
  const undo = useCallback(() => {
    const latest = stack.at(-1);
    if (!latest) return;
    setStack((prev) => prev.slice(0, -1));
    onRestore?.(restoreShotUndo(content, latest));
  }, [content, onRestore, stack]);
  const dismiss = useCallback(() => setStack([]), []);
  return {
    latest: stack.at(-1) ?? null,
    depth: stack.length,
    recordDelete,
    recordClear,
    undo,
    dismiss,
  };
}

function isEditableElement(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return el.isContentEditable || Boolean(el.closest("[contenteditable='true']"));
}

export interface ShotUndoBannerProps {
  record: ShotUndoRecord | null;
  /** 待撤销栈深度（>1 时在文案旁提示可连续撤销条数）。 */
  stackDepth?: number;
  onUndo: () => void;
  onDismiss: () => void;
  /** 是否监听 Ctrl/Cmd+Z 快捷键（输入框聚焦时自动让位给原生编辑撤销）。 */
  enableShortcut?: boolean;
  /** 自动收起延迟（毫秒），默认 12000ms；传 0 不自动收起。 */
  autoHideMs?: number;
  className?: string;
}

/**
 * 分镜删镜一键撤销条：
 * 展示「已删除镜头 #N · 撤销」，支持点击一键复原与 Ctrl/Cmd+Z 快捷键。
 */
export function ShotUndoBanner({
  record,
  stackDepth = 1,
  onUndo,
  onDismiss,
  enableShortcut = true,
  autoHideMs = 12_000,
  className = "",
}: ShotUndoBannerProps) {
  useEffect(() => {
    if (!record || !enableShortcut) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== "z") return;
      if (isEditableElement(event.target)) return;
      event.preventDefault();
      onUndo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [record, enableShortcut, onUndo]);

  useEffect(() => {
    if (!record || autoHideMs <= 0) return;
    const timer = window.setTimeout(onDismiss, autoHideMs);
    return () => window.clearTimeout(timer);
  }, [record, autoHideMs, onDismiss]);

  if (!record) return null;

  const snippet = record.deletedShot?.visual?.trim();

  return (
    <div
      role="status"
      aria-live="polite"
      data-shot-undo-banner
      className={`flex items-center gap-2 rounded-lg border border-line-strong bg-surface-popover/95 px-2.5 py-1.5 text-[11px] text-ink shadow-sm backdrop-blur-xs ${className}`}
    >
      <RotateCcw className="size-3.5 shrink-0 text-accent-warning" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-semibold text-ink">{record.label}</span>
        {snippet ? <span className="ml-1.5 text-ink-muted">「{snippet}」</span> : null}
        {stackDepth > 1 ? <span className="ml-1.5 tabular-nums text-ink-floor">（共 {stackDepth} 步可撤销）</span> : null}
      </span>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="h-6 shrink-0 gap-1 px-2 text-[11px] font-semibold text-ink hover:bg-surface-hover"
        onClick={onUndo}
        data-shot-undo-action
      >
        撤销
        <kbd className="hidden rounded border border-line-soft bg-surface-deep/70 px-1 text-[11px] font-normal text-ink-floor sm:inline">
          Ctrl+Z
        </kbd>
      </Button>
      <button
        type="button"
        aria-label="关闭撤销提示"
        onClick={onDismiss}
        className="grid size-5 shrink-0 place-items-center rounded text-ink-floor transition-colors hover:bg-surface-hover hover:text-ink"
        data-shot-undo-dismiss
      >
        <X className="size-3" aria-hidden="true" />
      </button>
    </div>
  );
}

"use client";

import type { MouseEventHandler } from "react";
import { CanvasQuickstartGuide } from "./canvas-quickstart-guide";

export function CanvasEmptyState({
  canCreateNodes,
  onOpenMenu,
  onEmptyTemplate,
  onImportWorkflow,
}: {
  canCreateNodes: boolean;
  onOpenMenu: MouseEventHandler<HTMLButtonElement>;
  onEmptyTemplate?: (flow: string) => void;
  onImportWorkflow?: (file: File) => void;
}) {
  if (!canCreateNodes) {
    return (
      <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center px-6" data-canvas-empty-guide>
        <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-line-soft bg-surface-panel/90 px-5 py-4 text-center shadow-card backdrop-blur-sm">
          <span className="text-sm font-semibold text-ink-muted">当前工作区为空</span>
          <span className="text-[11px] text-ink-floor">只读模式下无法添加节点</span>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center px-4 pt-16 pb-20 sm:px-6" data-canvas-empty-guide>
      <CanvasQuickstartGuide onOpenMenu={onOpenMenu} onEmptyTemplate={onEmptyTemplate} onImportWorkflow={onImportWorkflow} />
    </div>
  );
}

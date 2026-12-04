"use client";

import { X } from "lucide-react";

/**
 * 专注条（Y11c-2 K8）：顶部标明正在专注的对象与出口。
 * 视觉沿用画布既有 reference-pick 横幅（同位置、同胶囊、同暗色作用域），不新造浮层样式。
 */
export function CanvasFocusBar({ title, count = 1, onExit }: { title: string; /** 专注节点数；>1 时以「已专注 N 个节点」替代单节点标题。 */ count?: number; onExit: () => void }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-16 z-[75] flex justify-center" data-canvas-focus-bar>
      <div className="pointer-events-auto flex max-w-[calc(100%-2rem)] items-center gap-2 rounded-full border border-canvas-emphasis/40 bg-surface-popover/95 px-3 py-1.5 text-[12px] text-ink shadow-lg backdrop-blur-xl">
        <span className="text-ink-muted">专注</span>
        <span className="max-w-[240px] truncate font-semibold" data-focus-target>{count > 1 ? `已专注 ${count} 个节点` : title}</span>
        <span className="text-ink-muted">· Esc 退出</span>
        <button type="button" className="rounded-full p-1 text-ink-muted transition hover:bg-surface-hover hover:text-ink" onClick={onExit} aria-label="退出专注模式">
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

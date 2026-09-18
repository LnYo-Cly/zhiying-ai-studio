"use client";

/**
 * 「整理画布」执行后的悬浮确认条（LibTV §20.1）：[还原] 回整理前坐标快照 /
 * [保留] 关闭浮层；10s 无操作默认保留（计时在 use-canvas-viewport，组件本身无态）。
 * 视觉 = DESIGN.md 悬浮件：surface-popover 底 + 墨染投影（shadow-pop）+ 12px 圆角。
 */
export function CanvasOrganizeConfirm({
  open,
  onRestore,
  onKeep,
}: {
  open: boolean;
  onRestore: () => void;
  onKeep: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="absolute bottom-[160px] left-1/2 z-30 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-[12px] border border-line-soft bg-surface-popover/95 px-4 py-2.5 text-[12px] text-ink shadow-pop backdrop-blur-xl md:bottom-[110px]"
      data-organize-confirm
    >
      <span className="font-semibold text-ink-soft">是否保留此次整理结果？</span>
      <div className="flex gap-1.5">
        <button
          type="button"
          className="rounded-lg border border-line-strong bg-surface-app px-3 py-1.5 font-semibold text-ink-soft transition hover:bg-surface-hover"
          onClick={onRestore}
          data-organize-restore
        >
          还原
        </button>
        <button
          type="button"
          className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground transition hover:opacity-90"
          onClick={onKeep}
          data-organize-keep
        >
          保留
        </button>
      </div>
    </div>
  );
}

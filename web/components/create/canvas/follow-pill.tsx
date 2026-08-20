"use client";

// Agent 跟随 pill（LibTV §11.22.4）：fixed 悬挂于视口顶中，z-305；
// 「取消 ESC」与键盘 ESC 等价退出。
export function FollowPill({ title, onCancel }: { title: string; onCancel: () => void }) {
  return (
    <div className="pointer-events-none fixed left-1/2 top-0 z-[305] -translate-x-1/2">
      <div className="pointer-events-auto flex items-center gap-2 rounded-b-xl border border-line-strong border-t-0 bg-surface-toolbar px-3 py-1.5 text-xs text-ink shadow-[0_4px_10px_rgba(0,0,0,0.12)]" data-follow-pill>
        <span className="text-ink-muted">正在跟随</span>
        <span className="font-semibold">{title}</span>
        <button type="button" className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-ink-muted transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white active:scale-[0.96]" onClick={onCancel} aria-label="取消跟随">取消 ESC</button>
      </div>
    </div>
  );
}

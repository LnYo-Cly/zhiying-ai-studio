"use client";

import Link from "next/link";

// 画布级常驻覆盖层：loading 读取态 + unavailable 无权终态（覆盖整个工作区，非 banner 自隐）。
export function CanvasLoadingOverlay() {
  return (
    <div className="absolute inset-0 z-[90] grid place-items-center bg-surface-app/92 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-3 text-ink"><div className="size-10 animate-spin rounded-full border-2 border-line border-t-ink-soft" /><div className="text-sm font-black tracking-[-0.01em]">项目加载中...</div><div className="text-[11px] text-ink-floor">正在读取项目工作区和本地恢复副本</div></div>
    </div>
  );
}

export function CanvasUnavailableOverlay() {
  return (
    <div className="absolute inset-0 z-[90] grid place-items-center bg-surface-app/92 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-3 text-ink">
        <div className="text-sm font-black tracking-[-0.01em]">项目不存在或无权访问</div>
        <div className="text-[11px] text-ink-floor">该项目可能已删除，或当前账号没有访问权限；本地恢复副本未被覆盖。</div>
        <Link href="/" className="mt-1 rounded-lg bg-surface-hover px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover/80">返回工作台</Link>
      </div>
    </div>
  );
}

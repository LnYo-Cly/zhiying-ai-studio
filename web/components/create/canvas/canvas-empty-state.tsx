"use client";

import { Plus } from "lucide-react";

const EMPTY_TEMPLATES = [
  { label: "剧本 → 分镜 → 视频", flow: "opening" },
  { label: "AI 图片素材", flow: "image-assets:character-portrait" },
  { label: "智能剪辑", flow: "clip" },
] as const;

export function CanvasEmptyState({
  canCreateNodes,
  onOpenMenu,
  onEmptyTemplate,
}: {
  canCreateNodes: boolean;
  onOpenMenu: React.MouseEventHandler<HTMLButtonElement>;
  onEmptyTemplate?: (flow: string) => void;
}) {
  if (!canCreateNodes) {
    return (
      <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center px-6" data-canvas-empty-guide>
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="text-sm font-semibold text-ink-muted">当前工作区为空</span>
          <span className="text-[11px] text-ink-floor">只读模式下无法添加节点</span>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-10 grid place-items-center px-6" data-canvas-empty-guide>
      <div className="pointer-events-auto flex flex-col items-center gap-3 text-center">
        <div>
          <h2 className="text-base font-bold tracking-[-0.01em] text-ink">从一个节点开始</h2>
          <p className="mt-1 text-[11px] text-ink-floor">创建节点后，在节点下方继续完善创作指令。</p>
        </div>
        <button
          type="button"
          onClick={onOpenMenu}
          className="group inline-flex min-h-10 items-center gap-2 rounded-lg border border-line-strong bg-surface-node px-4 text-xs font-semibold text-ink transition hover:border-accent-info/60 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-info/50"
        >
          <Plus className="size-4 text-ink-floor transition group-hover:text-accent-info" aria-hidden="true" />
          添加节点
        </button>
        {onEmptyTemplate ? (
          <div className="flex flex-wrap justify-center gap-2" data-canvas-empty-templates>
            {EMPTY_TEMPLATES.map((template) => (
              <button
                key={template.flow}
                type="button"
                onClick={() => onEmptyTemplate(template.flow)}
                className="rounded-lg border border-line-soft bg-surface-node/70 px-3 py-1.5 text-[11px] font-semibold text-ink-muted transition hover:border-accent-info/50 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-info/40"
              >
                {template.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

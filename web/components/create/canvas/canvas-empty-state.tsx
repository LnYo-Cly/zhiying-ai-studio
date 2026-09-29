"use client";

import { Clapperboard, ImageIcon, Plus, Scissors, type LucideIcon } from "lucide-react";

const EMPTY_TEMPLATES: { label: string; hint: string; flow: string; icon: LucideIcon }[] = [
  { label: "剧本 → 分镜 → 视频", hint: "从一段剧本拆镜出片", flow: "opening", icon: Clapperboard },
  { label: "AI 图片素材", hint: "批量生成角色与场景素材", flow: "image-assets:character-portrait", icon: ImageIcon },
  { label: "智能剪辑", hint: "素材拖进时间线成片", flow: "clip", icon: Scissors },
];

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
      <div className="pointer-events-auto flex flex-col items-center gap-4 text-center">
        <div>
          <h2 className="text-base font-bold tracking-[-0.01em] text-ink">从一个节点开始</h2>
          <p className="mt-1 text-[11px] text-ink-floor">创建节点后，在节点下方继续完善创作指令。</p>
        </div>
        <button
          type="button"
          onClick={onOpenMenu}
          className="group inline-flex min-h-10 items-center gap-2 rounded-lg border border-line-strong bg-surface-node px-4 text-xs font-semibold text-ink transition hover:border-canvas-emphasis/60 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-canvas-emphasis/50"
        >
          <Plus className="size-4 text-ink-floor transition group-hover:text-canvas-emphasis" aria-hidden="true" />
          添加节点
        </button>
        {onEmptyTemplate ? (
          <div className="grid grid-cols-3 gap-2" data-canvas-empty-templates>
            {EMPTY_TEMPLATES.map((template) => (
              <button
                key={template.flow}
                type="button"
                onClick={() => onEmptyTemplate(template.flow)}
                className="group flex w-40 flex-col items-start gap-1.5 rounded-xl border border-line-soft bg-surface-panel/80 px-3 py-2.5 text-left transition hover:border-canvas-emphasis/50 hover:bg-surface-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-canvas-emphasis/40"
              >
                <span className="grid size-7 place-items-center rounded-md bg-surface-node text-ink-muted transition group-hover:text-canvas-emphasis">
                  <template.icon className="size-3.5" aria-hidden="true" />
                </span>
                <span className="text-[11px] font-semibold text-ink">{template.label}</span>
                <span className="text-[10px] leading-4 text-ink-floor">{template.hint}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

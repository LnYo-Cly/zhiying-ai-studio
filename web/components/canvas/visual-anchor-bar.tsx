"use client";

import { Image as ImageIcon, Lock, MapPin, Palette, UserRound, type LucideIcon } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { VisualAnchorItem, VisualAnchorKind } from "./visual-anchor-summary";

const KIND_META: Record<VisualAnchorKind, { label: string; icon: LucideIcon; tone: string }> = {
  character: { label: "角色", icon: UserRound, tone: "bg-accent-info-tint text-accent-info" },
  scene: { label: "场景", icon: MapPin, tone: "bg-accent-success-tint text-accent-success" },
  style: { label: "风格", icon: Palette, tone: "bg-accent-warning-tint text-accent-warning" },
  ref: { label: "参考", icon: ImageIcon, tone: "bg-surface-hover text-ink-muted" },
};

export interface VisualAnchorBarProps {
  anchors: readonly VisualAnchorItem[];
  mutedIds: readonly string[];
  onToggle: (anchorId: string) => void;
}

/**
 * 「已锁定视觉参考锚点」可视化注入条：
 * 无视觉锚点时不渲染任何 DOM；连接角色/场景/参考图或启用风格锁定时，
 * 以紧凑水平 chip 条展示当前注入的视觉一致性锚点，支持单镜点击暂屏蔽/恢复与悬停预览约束句。
 */
export function VisualAnchorBar({ anchors, mutedIds, onToggle }: VisualAnchorBarProps) {
  if (!anchors.length) return null;
  const mutedSet = new Set(mutedIds);
  const activeCount = anchors.length - anchors.filter((item) => mutedSet.has(item.id)).length;

  return (
    <div
      data-visual-anchor-bar
      aria-label="已锁定视觉参考锚点"
      className="mx-3 mb-1 flex items-center gap-1.5 overflow-x-auto py-0.5"
    >
      <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-ink-floor">
        <Lock className="size-2.5 shrink-0 text-ink-muted" aria-hidden="true" />
        <span>已锁定参考</span>
        <span className="tabular-nums text-ink-muted" data-visual-anchor-count>
          {activeCount}/{anchors.length}
        </span>
      </span>
      <div className="flex min-w-0 items-center gap-1">
        {anchors.map((anchor) => {
          const active = !mutedSet.has(anchor.id);
          const meta = KIND_META[anchor.kind];
          const Icon = meta.icon;
          return (
            <Tooltip key={anchor.id}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    data-visual-anchor-chip={anchor.id}
                    data-anchor-kind={anchor.kind}
                    data-anchor-active={active ? "true" : "false"}
                    aria-pressed={active}
                    aria-label={`${meta.label}锚点 ${anchor.label}（${active ? "已启用，点击暂屏蔽" : "已暂屏蔽，点击启用"}）`}
                    title={anchor.constraintText}
                    onClick={() => onToggle(anchor.id)}
                    className={cn(
                      "group inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border pl-1 pr-2 text-[11px] font-medium transition-[background-color,border-color,color,opacity] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong",
                      active
                        ? "border-line-strong bg-surface-panel text-ink hover:border-canvas-emphasis/40 hover:bg-surface-hover"
                        : "border-dashed border-line-soft bg-surface-node/50 text-ink-floor opacity-65 hover:opacity-95",
                    )}
                  />
                }
              >
                {anchor.previewUrl ? (
                  <img
                    src={anchor.previewUrl}
                    alt=""
                    className={cn("size-4 shrink-0 rounded-full object-cover ring-1 ring-line-soft", !active && "grayscale")}
                    draggable={false}
                  />
                ) : (
                  <span className={cn("grid size-4 shrink-0 place-items-center rounded-full", meta.tone)}>
                    <Icon className="size-2.5" aria-hidden="true" />
                  </span>
                )}
                <span className={cn("max-w-[92px] truncate", !active && "line-through")}>{anchor.label}</span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 shrink-0 rounded-full transition-colors",
                    active ? "bg-accent-success" : "bg-line-strong",
                  )}
                />
              </TooltipTrigger>
              <TooltipContent
                side="top"
                className="max-w-[280px] flex-col items-start gap-1 border border-line-strong bg-surface-popover px-2.5 py-2 text-left text-[11px] leading-4 text-ink shadow-pop"
              >
                <div className="flex w-full items-center justify-between gap-2 text-[10px] text-ink-muted">
                  <span className="font-semibold text-ink-soft">{meta.label}锚点</span>
                  <span>{active ? "本镜生效 · 点击暂屏蔽" : "本镜已屏蔽 · 点击恢复"}</span>
                </div>
                <p className="m-0 break-words text-[11px] leading-4 text-ink">{anchor.constraintText}</p>
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}

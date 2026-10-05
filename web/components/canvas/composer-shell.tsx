"use client";

import type { ButtonHTMLAttributes, HTMLAttributes, KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";

// Composer 公共壳（LibTV §11.22.3）：节点下方 Composer 与 Agent 面板输入区
// 共用的表面/输入面/控件钮/发送钮/pill 样式底座。几何（660px 反缩放锚点等）
// 由各使用方负责，这里只统一视觉与交互细节。
//
// 变体：node = 节点下方浮层（#262626/#363636）；panel = Agent 抽屉内（#212121/#525252）。
// className 必须 cn 合并——rest 覆盖会把 flex 底栏打成 block 竖排（实测 660×365 崩布局）。

export function ComposerSurface({ variant = "node", className, children, ...rest }: { variant?: "node" | "panel" } & HTMLAttributes<HTMLDivElement>) {
  const surface = variant === "node"
    ? "border-line bg-surface-toolbar shadow-card"
    : "border-line bg-surface-input";
  return <div className={cn("relative flex flex-col overflow-hidden rounded-[16px] border", surface, className)} data-composer-surface={variant} {...rest}>{children}</div>;
}

// 输入面：rounded-xl 内衬 + 覆盖式 placeholder（占位不进入草稿正文）。
export function ComposerInputArea({ placeholder, showPlaceholder, children, className, ...rest }: { placeholder: string; showPlaceholder: boolean } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("relative flex min-h-20 flex-1 flex-col overflow-hidden rounded-xl p-2", className)} data-composer-input-area {...rest}>
      {showPlaceholder ? <p aria-hidden="true" className="pointer-events-none absolute left-2 top-2 m-0 text-[14px] leading-[25.2px] text-ink-floor">{placeholder}</p> : null}
      {children}
    </div>
  );
}

export function ComposerControls({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex min-h-11 items-center gap-1 px-2 sm:min-h-8 sm:h-8", className)} data-composer-controls {...rest}>{children}</div>;
}

// 主路径触控 ≥44px；桌面保持 32px 密度（LibTV 对齐）。
const iconButtonClass = "grid size-11 shrink-0 place-items-center rounded-lg text-ink-muted transition-[background-color,color,transform] duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent sm:size-8";

export function ComposerIconButton({ label, className, children, ...rest }: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} className={cn(iconButtonClass, className)} {...rest}>{children}</button>;
}

// 底栏文字选择钮（模型/生成类型/设置摘要）。
const selectorClass = "flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-[13px] text-ink-muted transition-[background-color,color,transform] duration-150 hover:bg-surface-hover hover:text-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96] sm:h-8 sm:min-h-0";

export function ComposerSelectorButton({ className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cn(selectorClass, className)} {...rest}>{children}</button>;
}

export function ComposerSendButton({ label = "发送", className, disabled, children, ...rest }: { label?: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} disabled={disabled} className={cn("grid size-11 shrink-0 place-items-center rounded-[12px] bg-primary text-primary-foreground shadow-sm transition-[background-color,opacity,transform] duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-surface-hover sm:size-8", className)} {...rest}>{children ?? <ArrowUp className="size-3" />}</button>;
}

// 快捷操作 pill（媒体 Composer 顶部一行：参考/标记/特效/角色库/运镜…）。
export function ComposerPill({ icon, label, active = false, className, ...rest }: { icon?: ReactNode; label: string; active?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const tone = active
    ? "bg-surface-hover text-ink"
    : "bg-ink/5 text-ink-muted hover:bg-surface-hover hover:text-ink";
  return (
    <button type="button" aria-pressed={active} className={cn("flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-full px-3 text-xs font-normal leading-normal transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96] sm:h-[26px] sm:min-h-0", tone, className)} {...rest}>
      {icon}<span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

/** 输入区高度手柄：顶部居中 pill，拖动或 ↑↓ 调整（shift 大步进）；画布快捷键监听挂在 window，手柄处理的 ↑↓ 必须止住冒泡。 */
export function ComposerResizeHandle({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (px: number) => void }) {
  const clamp = (next: number) => Math.min(max, Math.max(min, Math.round(next)));
  const startResize = (down: ReactPointerEvent<HTMLDivElement>) => {
    down.preventDefault();
    const startY = down.clientY;
    const startHeight = value;
    const onMove = (move: PointerEvent) => onChange(clamp(startHeight + (startY - move.clientY)));
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 60 : 12;
    const next = event.key === "ArrowUp" ? value + step : event.key === "ArrowDown" ? value - step : null;
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    onChange(clamp(next));
  };
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="调整输入区高度"
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      data-composer-resize
      className="absolute left-1/2 top-1 z-10 h-4 w-14 -translate-x-1/2 cursor-row-resize touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
      onPointerDown={startResize}
      onKeyDown={onKeyDown}
    >
      <span aria-hidden="true" className="absolute left-1/2 top-1.5 h-1 w-8 -translate-x-1/2 rounded-full bg-ink/20" />
    </div>
  );
}

// 引用/mention chip：节点 Composer 引用卡与 Agent mention 共用的删除交互。
export function ComposerChip({ label, kind, color, onRemove }: { label: string; kind?: string; color?: string | null; onRemove?: () => void }) {
  return (
    <span
      className="inline-flex items-center gap-0.5 rounded-full border border-line-strong bg-ink/5 py-0.5 pl-2.5 pr-0.5 text-[11px] font-semibold text-ink"
      style={color ? { borderColor: color, backgroundColor: `${color}14` } : undefined}
      data-composer-chip
    >
      @{label}{kind ? <span className="text-ink-floor">· {kind}</span> : null}
      {onRemove ? (
        <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink sm:size-7" onClick={onRemove} aria-label={`移除 ${label}`}>×</button>
      ) : null}
    </span>
  );
}

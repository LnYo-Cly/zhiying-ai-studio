"use client";

import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { ArrowUp } from "lucide-react";

// Composer 公共壳（LibTV §11.22.3）：节点下方 Composer 与 Agent 面板输入区
// 共用的表面/输入面/控件钮/发送钮/pill 样式底座。几何（660px 反缩放锚点等）
// 由各使用方负责，这里只统一视觉与交互细节。
//
// 变体：node = 节点下方浮层（#262626/#363636）；panel = Agent 抽屉内（#212121/#525252）。

export function ComposerSurface({ variant = "node", className = "", children, ...rest }: { variant?: "node" | "panel" } & HTMLAttributes<HTMLDivElement>) {
  const surface = variant === "node"
    ? "border-[#363636] bg-[#262626] shadow-[0_4px_10px_rgba(0,0,0,0.12)]"
    : "border-[#525252] bg-[#212121]";
  return <div className={`relative flex flex-col overflow-hidden rounded-[16px] border ${surface} ${className}`} data-composer-surface={variant} {...rest}>{children}</div>;
}

// 输入面：rounded-xl 内衬 + 覆盖式 placeholder（占位不进入草稿正文）。
export function ComposerInputArea({ placeholder, showPlaceholder, children, className = "", ...rest }: { placeholder: string; showPlaceholder: boolean } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`relative flex min-h-20 flex-1 flex-col overflow-hidden rounded-xl p-2 ${className}`} data-composer-input-area {...rest}>
      {showPlaceholder ? <p aria-hidden="true" className="pointer-events-none absolute left-2 top-2 m-0 text-[14px] leading-[25.2px] text-[#525252]">{placeholder}</p> : null}
      {children}
    </div>
  );
}

export function ComposerControls({ children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className="flex h-8 items-center gap-1 px-2" data-composer-controls {...rest}>{children}</div>;
}

const iconButtonClass = "grid size-8 shrink-0 place-items-center rounded-lg text-[#919191] transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

export function ComposerIconButton({ label, children, ...rest }: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} className={iconButtonClass} {...rest}>{children}</button>;
}

// 底栏文字选择钮（模型/生成类型/设置摘要）。
const selectorClass = "flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[13px] text-[#9ca0a8] transition-[background-color,color,transform] duration-150 hover:bg-[#2a2c30] hover:text-[#d9dadd] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 active:scale-[0.96]";

export function ComposerSelectorButton({ className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`${selectorClass} ${className}`} {...rest}>{children}</button>;
}

export function ComposerSendButton({ label = "发送", disabled, children, ...rest }: { label?: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} disabled={disabled} className="grid size-8 shrink-0 place-items-center rounded-[12px] bg-white text-[#18181b] shadow-sm transition-[background-color,opacity,transform] duration-150 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-white" {...rest}>{children ?? <ArrowUp className="size-3" />}</button>;
}

// 快捷操作 pill（媒体 Composer 顶部一行：参考/标记/特效/角色库/运镜…）。
export function ComposerPill({ icon, label, ...rest }: { icon?: ReactNode; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="flex h-[26px] shrink-0 items-center justify-center gap-1 rounded-full bg-white/5 px-3 text-xs font-normal leading-normal text-[#919191] transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-[#f7f7f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 active:scale-[0.96]" {...rest}>
      {icon}<span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

// 引用/mention chip：节点 Composer 引用卡与 Agent mention 共用的删除交互。
export function ComposerChip({ label, kind, onRemove }: { label: string; kind?: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#525252] bg-white/5 py-0.5 pl-2.5 pr-1 text-[11px] font-semibold text-[#cfd3da]" data-composer-chip>
      @{label}{kind ? <span className="text-[#777c85]">· {kind}</span> : null}
      <button type="button" className="-m-1.5 grid size-4 place-items-center rounded-full p-1.5 text-[#858a93] transition-colors hover:bg-white/10 hover:text-white" onClick={onRemove} aria-label={`移除 ${label}`}>×</button>
    </span>
  );
}

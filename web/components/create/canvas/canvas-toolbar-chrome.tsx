"use client";

import type { ReactElement } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** 工具组分隔：dock 内的轻竖线（LibTV 工具栏分组惯例）。 */
export function Divider() {
  return <span aria-hidden="true" className="mx-0.5 block h-5 w-px shrink-0 bg-line" />;
}

// 工具栏悬浮提示：Tooltip 走 body portal，吃不到画布作用域，需显式主题配色。
export function Tip({ label, children }: { label: string; children: ReactElement }) {
  return <Tooltip><TooltipTrigger render={children} /><TooltipContent side="top" className="border border-line-strong bg-surface-hover text-ink-bright">{label}</TooltipContent></Tooltip>;
}

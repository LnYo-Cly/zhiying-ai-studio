"use client";

import type { ReactElement } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * 原生 title 属性的组件库替代：即时显示、触屏可见、主题化样式。
 * 高频拖拽手柄（如连线端口）继续用原生 title（避免拖拽干扰）。
 */
export function TitleTip({ label, children, side = "top" }: { label: string; children: ReactElement; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side={side} className="border border-line-strong bg-surface-hover text-ink-bright">{label}</TooltipContent>
    </Tooltip>
  );
}

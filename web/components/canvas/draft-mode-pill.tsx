"use client";

import { Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DRAFT_VIDEO_QUALITY } from "./node-local-composer-types";

export interface DraftModePillProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  draftQuality?: string;
  draftModelName?: string;
  draftCredits?: number | null;
  finalCredits?: number | null;
  disabled?: boolean;
}

/**
 * 视频 Composer 底栏「草稿试拍」开关胶囊：
 * 开启时压低分辨率至 480P 并切低耗草稿模型，展示琥珀色「草稿 · 低耗预览」徽标。
 */
export function DraftModePill({
  checked,
  onCheckedChange,
  draftQuality = DRAFT_VIDEO_QUALITY.toUpperCase(),
  draftModelName,
  draftCredits,
  finalCredits,
  disabled = false,
}: DraftModePillProps) {
  const savedCredits =
    finalCredits != null && draftCredits != null && finalCredits > draftCredits
      ? finalCredits - draftCredits
      : null;
  const tipText = checked
    ? `草稿试拍已开启：以 ${draftQuality}${draftModelName ? ` · ${draftModelName}` : ""} 低耗预览${savedCredits ? `（单次省 ${savedCredits} 积分）` : ""}，满意后可一键升级正片`
    : `开启草稿试拍：自动降至 ${draftQuality} 低耗快速预览，满意后再一键升级正片`;

  return (
    <div className="flex shrink-0 items-center gap-1" data-draft-mode-pill data-draft-active={checked ? "true" : "false"}>
      <Tooltip>
        <TooltipTrigger
          render={
            <div
              className={cn(
                "flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2 text-[11px] font-medium transition-[background-color,border-color,color] duration-150",
                checked
                  ? "border-accent-warning/40 bg-accent-warning-tint text-accent-warning"
                  : "border-line-soft bg-surface-panel/80 text-ink-muted hover:border-line hover:bg-surface-hover hover:text-ink-soft",
                disabled && "opacity-50",
              )}
            />
          }
        >
          <span
            className={cn("inline-flex select-none items-center gap-1 whitespace-nowrap", !disabled && "cursor-pointer")}
            onClick={() => { if (!disabled) onCheckedChange(!checked); }}
          >
            <Zap className="size-3 shrink-0" aria-hidden="true" />
            <span>草稿试拍</span>
          </span>
          <Switch
            checked={checked}
            onCheckedChange={(next) => onCheckedChange(next)}
            disabled={disabled}
            aria-label="草稿试拍"
            className="h-3.5 w-6 data-[checked]:bg-accent-warning [&_[data-slot=switch-thumb]]:top-0.5 [&_[data-slot=switch-thumb]]:left-0.5 [&_[data-slot=switch-thumb]]:size-2.5 [&_[data-slot=switch-thumb]]:data-[checked]:translate-x-2.5"
          />
        </TooltipTrigger>
        <TooltipContent
          side="top"
          className="max-w-[260px] border border-line-strong bg-surface-popover px-2.5 py-1.5 text-[11px] leading-4 text-ink shadow-pop"
        >
          {tipText}
        </TooltipContent>
      </Tooltip>
      {checked ? (
        <Badge
          variant="outline"
          data-draft-preview-badge
          className="h-5 border-accent-warning/35 bg-accent-warning-tint px-1.5 text-[10px] font-medium text-accent-warning"
        >
          草稿 · 低耗预览
        </Badge>
      ) : null}
    </div>
  );
}

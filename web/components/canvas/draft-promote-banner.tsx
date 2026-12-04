"use client";

import { LoaderCircle, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { DRAFT_VIDEO_QUALITY, VIDEO_QUALITIES, type VideoSettings } from "./node-local-composer-types";

/**
 * 判断节点是否为「已完成的草稿视频节点」：
 * 读取 content.draft 或 config.draft / config.draftMode，且已完成（非生成中/错误态）。
 */
export function isCompletedDraftVideoNode(node: WorkflowNode | null | undefined): boolean {
  if (!node || node.kind !== "video") return false;
  if (node.status === "generating" || node.status === "error") return false;
  const content = node.content?.kind === "video" ? node.content : undefined;
  const isDraft = content?.draft === true
    || node.config?.draft === true
    || node.config?.draftMode === true;
  if (!isDraft) return false;
  return node.status === "success"
    || content?.status === "succeeded"
    || Boolean(content?.videoUrl || content?.assetIds?.length);
}

/**
 * 草稿升正片目标清晰度：优先沿用草稿提交时记录的 finalQuality，
 * 否则使用当前非 480p 设置，兜底 1080p。
 */
export function resolvePromoteQuality(
  node: Pick<WorkflowNode, "content">,
  videoSettings: Pick<VideoSettings, "quality">,
): VideoSettings["quality"] {
  const finalQuality = node.content?.kind === "video" ? node.content.finalQuality : undefined;
  if (finalQuality && (VIDEO_QUALITIES as readonly string[]).includes(finalQuality) && finalQuality !== DRAFT_VIDEO_QUALITY) {
    return finalQuality as VideoSettings["quality"];
  }
  return videoSettings.quality !== DRAFT_VIDEO_QUALITY ? videoSettings.quality : "1080p";
}

export interface DraftPromoteTarget {
  quality: VideoSettings["quality"];
  modelId?: string;
  modelName?: string;
}

/** 已完成的草稿视频节点返回正片目标参数，其余节点返回 null。 */
export function resolvePromoteTarget(
  node: WorkflowNode | null | undefined,
  videoSettings: Pick<VideoSettings, "quality">,
  models: readonly ModelCatalogItem[],
  currentModelItem?: ModelCatalogItem,
): DraftPromoteTarget | null {
  if (!isCompletedDraftVideoNode(node)) return null;
  const savedFinalId = node?.content?.kind === "video" ? node.content.finalModelId : undefined;
  const finalModel = (savedFinalId ? models.find((item) => item.id === savedFinalId) : undefined) ?? currentModelItem;
  return {
    quality: resolvePromoteQuality(node!, videoSettings),
    modelId: finalModel?.id ?? savedFinalId,
    modelName: finalModel?.displayName,
  };
}

export interface DraftPromoteBannerProps {
  targetQuality: string;
  targetModelName?: string;
  busy?: boolean;
  disabled?: boolean;
  onPromote: () => void;
}

/**
 * 已完成草稿视频节点 Composer 顶部的升级横幅：
 * 保留草稿原件，一键以完整清晰度与正片模型派生生成新节点。
 */
export function DraftPromoteBanner({
  targetQuality,
  targetModelName,
  busy = false,
  disabled = false,
  onPromote,
}: DraftPromoteBannerProps) {
  const spec = `${targetQuality.toUpperCase()}${targetModelName ? ` · ${targetModelName}` : ""}`;
  return (
    <div
      data-draft-promote-banner
      className="mx-2.5 mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-accent-warning/30 bg-accent-warning-tint px-2.5 py-1.5"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <Badge
          variant="outline"
          data-draft-banner-badge
          className="h-4 shrink-0 border-accent-warning/40 bg-surface-panel/85 px-1.5 text-[10px] font-semibold text-accent-warning"
        >
          草稿
        </Badge>
        <span className="truncate text-[11px] font-medium text-ink">草稿试拍已完成</span>
        <span className="hidden truncate text-[10px] text-ink-muted sm:inline">
          保留原稿 · 升至 {spec}
        </span>
      </div>
      <Button
        type="button"
        size="xs"
        data-draft-promote-button
        disabled={disabled || busy}
        onClick={onPromote}
        className="h-6 shrink-0 gap-1 rounded-full bg-canvas-emphasis px-2.5 text-[11px] font-semibold text-canvas-emphasis-foreground shadow-xs hover:opacity-90"
      >
        {busy ? <LoaderCircle className="size-3 animate-spin" aria-hidden="true" /> : <Sparkles className="size-3" aria-hidden="true" />}
        <span>满意 · 一键生成正片</span>
      </Button>
    </div>
  );
}

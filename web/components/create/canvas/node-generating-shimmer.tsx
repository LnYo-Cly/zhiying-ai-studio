"use client";

import { Film, Image as ImageIcon, Music, Type } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * 节点生成中 shimmer（LibTV §五.18/§六.23）——图片/视频/音频共用的异步动效：
 *
 * - 空体首生成：暗底 + 骨架块（内容将至）+ 整卡慢扫光；
 * - 已有内容再生成（编辑/高清/变体）：旧内容压暗虚化当底 + 同一扫光；
 * - 底部状态胶囊：类型图标 + 生成中进度 + 取消（事件走 canvas 既有
 *   zhiying:canvas-cancel-generation，不在本组件内引操作依赖）。
 *
 * 由 workflow-node-card 在 node.status === "generating" 时整卡覆盖，
 * 媒体 preview 内部不再各自画 loading——单一宿主，样式全节点一致。
 */

const KIND_ICON = { image: ImageIcon, video: Film, audio: Music, text: Type } as const;

export function NodeGeneratingShimmer({
  nodeId,
  kind,
  progress,
  hasContent,
  stage,
}: {
  nodeId: string;
  kind: keyof typeof KIND_ICON;
  /** 0–100；null = 后端未回报进度。 */
  progress: number | null;
  /** 有旧内容（编辑/高清/变体再生成）时压暗虚化旧图当底，否则铺骨架。 */
  hasContent: boolean;
  /** 提交阶段（queued/running，来自 content.status）；缺省按 running。 */
  stage?: string | null;
}) {
  const Icon = KIND_ICON[kind] ?? ImageIcon;
  const percent = typeof progress === "number" && progress > 0 ? Math.min(100, Math.round(progress)) : null;
  // 阶段文案：图片上游不回报真实进度，用阶段推进替代百分比（排队→生成中→落库），
  // 视频有真 progress 时优先显示百分比。
  const stageLabel = stage === "queued" ? "排队中" : kind === "image" ? "生成中" : "生成中";
  const etaHint = kind === "image" ? "（约 1 分钟）" : kind === "video" ? "（约 2–5 分钟）" : "";
  return (
    <div
      className={`pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[12px] ${hasContent ? "bg-[#111]/55 backdrop-blur-[2px]" : "bg-surface-deep/92"}`}
      role="status"
      aria-live="polite"
      data-node-generating-shimmer
    >
      {/* 骨架（仅空体）：媒体位 + 标题行，读作「内容将至」 */}
      {!hasContent ? (
        <div className="absolute inset-0 flex flex-col gap-2 p-3" aria-hidden="true">
          <Skeleton className="min-h-0 flex-1 rounded-[8px]" />
          <div className="flex shrink-0 items-center gap-2">
            <Skeleton className="size-4 shrink-0 rounded-full" />
            <Skeleton className="h-3 w-2/5 rounded" />
          </div>
        </div>
      ) : null}

      {/* 整卡扫光：光带横穿（keyframes shimmer-sweep，reduced-motion 时静止） */}
      <div
        className="node-generating-sweep absolute inset-y-0 left-0 w-[34%] bg-gradient-to-r from-transparent via-white/[0.09] to-transparent"
        style={{ animation: "shimmer-sweep 2.4s ease-in-out infinite" }}
        aria-hidden="true"
      />

      {/* 状态胶囊：底部居中，含取消 */}
      <div className="absolute inset-x-0 bottom-2.5 z-10 flex justify-center">
        <div className="pointer-events-auto flex min-h-8 items-center gap-2 rounded-lg border-[0.5px] border-[rgba(196,196,196,0.6)] bg-[rgba(0,0,0,0.45)] px-3.5 py-1.5 backdrop-blur-[16px]">
          <Icon className="size-3.5 shrink-0 text-white/70" aria-hidden="true" />
          <span className="whitespace-nowrap text-[13px] font-medium text-white">
            {percent != null ? `${stageLabel} ${percent}%` : `${stageLabel}…${etaHint}`}
          </span>
          <button
            type="button"
            className="whitespace-nowrap text-[13px] text-white/50 transition-colors hover:text-ink"
            onClick={(e) => {
              e.stopPropagation();
              window.dispatchEvent(new CustomEvent("zhiying:canvas-cancel-generation", { detail: { nodeId } }));
            }}
          >
            取消
          </button>
        </div>
      </div>
    </div>
  );
}

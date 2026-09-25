"use client";

import { Zap } from "lucide-react";
import { useState } from "react";
import type { ComposerDraft, ComposerQuote } from "@/lib/zhiying/studio-agent/types";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { readGenerationAutoAllow, writeGenerationAutoAllow } from "./generation-confirm-prefs";

/**
 * 扣费生成确认卡（P-D）：报价 → 提交之间的人工闸门。
 * 节点 Composer 与 Agent request_generation 审批共用；「不再询问」偏好由
 * generation-confirm-prefs.ts 持久化，卡内自管（各入口免接线）。
 */

export type GenerationConfirmParam = { label: string; value: string };

const VIDEO_TYPE_LABELS: Record<string, string> = {
  "text-to-video": "文生视频",
  "image-to-video": "图生视频",
  "video-extend": "视频延长",
};

/** 把 ComposerDraft.parameters 转成确认卡可读的参数行（不含引用列表）。 */
export function describeDraftParameters(draft: ComposerDraft): GenerationConfirmParam[] {
  const params = draft.parameters;
  const rows: GenerationConfirmParam[] = [];
  const push = (label: string, value: unknown) => {
    if (value !== undefined && value !== null && value !== "") rows.push({ label, value: String(value) });
  };
  if (params.draft === true) push("模式", "草稿");
  const video = params.video as { generationType?: string; ratio?: string; quality?: string; durationSeconds?: number; generateAudio?: boolean; count?: number } | undefined;
  if (video) {
    push("生成方式", VIDEO_TYPE_LABELS[video.generationType ?? ""] ?? video.generationType);
    push("比例", video.ratio === "Auto" ? "自动" : video.ratio);
    push("画质", video.quality);
    push("时长", video.durationSeconds !== undefined ? `${video.durationSeconds}s` : undefined);
    if (video.generateAudio) push("音效", "开");
    push("数量", video.count);
  }
  const image = params.image as { ratio?: string; resolution?: string; count?: number } | undefined;
  if (image) {
    push("比例", image.ratio === "Auto" ? "自动" : image.ratio);
    push("分辨率", image.resolution);
    push("数量", image.count);
  }
  if (!video && !image) push("模态", draft.modality);
  return rows;
}

export function GenerationConfirmCard({
  title = "确认生成",
  estimatedCredits,
  balance,
  modelLabel,
  params,
  warnings = [],
  onConfirm,
  onCancel,
  busy = false,
}: {
  title?: string;
  /** 预估积分；null = 报价不可用，不捏造数字。 */
  estimatedCredits: number | null;
  balance?: number | null;
  modelLabel?: string;
  params?: GenerationConfirmParam[];
  warnings?: string[];
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}) {
  const [autoAllow, setAutoAllow] = useState(() => readGenerationAutoAllow());
  return (
    <Card
      data-generation-confirm
      className="size-full justify-center gap-3 rounded-[16px] border border-line bg-surface-card p-4 shadow-pop ring-0"
      role="alertdialog"
      aria-label={title}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-ink">{title}</span>
        {modelLabel ? <span className="truncate text-[11px] text-ink-floor">{modelLabel}</span> : null}
      </div>
      <div className="flex items-baseline gap-2">
        <Zap className="size-3.5 translate-y-px text-accent-warning" />
        {estimatedCredits !== null ? (
          <span className="text-base font-semibold text-ink" data-confirm-cost>
            ≈ {estimatedCredits} 积分
          </span>
        ) : (
          <span className="text-[11px] text-ink-floor" data-confirm-cost>
            积分成本以提交时后端冻结为准
          </span>
        )}
        {typeof balance === "number" ? (
          <span className="text-[11px] text-ink-floor">余额 {balance}</span>
        ) : null}
      </div>
      {params?.length ? (
        <div className="flex flex-wrap gap-1" data-confirm-params>
          {params.map((param) => (
            <span key={param.label} className="rounded-full border border-line bg-ink/5 px-2 py-0.5 text-[10px] text-ink-floor">
              {param.label} {param.value}
            </span>
          ))}
        </div>
      ) : null}
      {warnings.length ? (
        <ul className="space-y-0.5 text-[11px] text-accent-warning" data-confirm-warnings>
          {warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      ) : null}
      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-ink-floor select-none">
        <input
          type="checkbox"
          className="size-3 accent-current"
          checked={autoAllow}
          onChange={(event) => { setAutoAllow(event.target.checked); writeGenerationAutoAllow(event.target.checked); }}
          data-confirm-auto-allow
        />
        不再询问（自动放行付费生成）
      </label>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          className="rounded-lg px-3 py-1.5 text-xs text-ink-floor transition-colors hover:bg-ink/5 hover:text-ink"
          onClick={onCancel}
          disabled={busy}
        >
          取消
        </button>
        <button
          type="button"
          className={cn(
            "rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-surface-card transition-opacity",
            busy ? "opacity-50" : "hover:opacity-90",
          )}
          onClick={onConfirm}
          disabled={busy}
          data-confirm-submit
        >
          {busy ? "提交中…" : "确认生成"}
        </button>
      </div>
    </Card>
  );
}

/** Composer 待确认报价 → 确认卡挂载层。fixed=展开态遮罩居中；否则铺满 Composer 表面。 */
export function GenerationConfirmLayer({
  pending,
  modelLabel,
  fixed = false,
  onConfirm,
  onCancel,
}: {
  pending: { quote: ComposerQuote; draft: ComposerDraft } | null;
  modelLabel?: string;
  fixed?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!pending) return null;
  const card = (
    <GenerationConfirmCard
      estimatedCredits={pending.quote.estimatedCredits}
      balance={pending.quote.balance}
      modelLabel={modelLabel}
      params={describeDraftParameters(pending.draft)}
      warnings={pending.quote.warnings}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
  if (fixed) {
    return (
      <div className="fixed inset-0 z-[80] grid place-items-center bg-surface-app/60 p-4">
        <div className="h-auto w-[min(420px,92vw)]">{card}</div>
      </div>
    );
  }
  return <div className="absolute inset-0 z-30 p-1">{card}</div>;
}

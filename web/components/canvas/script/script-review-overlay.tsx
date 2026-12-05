"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SceneSection } from "@/lib/zhiying/workflow-types";

/**
 * AI 拆镜预审浮层（script-panel 拆出控规模）：场块 + 镜行摘要 + 移除场/确认。
 * 镜号用全局预览（#全场序号，累计 index+1——T4），非场内 j+1。
 */
export function ScriptReviewOverlay({ review, onConfirm, onCancel, onRemoveScene, confirmLabel }: {
  review: SceneSection[];
  onConfirm: () => void;
  onCancel: () => void;
  onRemoveScene: (index: number) => void;
  /** 确认键文案：抽屉默认「确认进入分镜」，卡上用「确认生成分镜」。 */
  confirmLabel?: string;
}) {
  // 各场起始偏移：全场累计镜号
  let running = 0;
  const starts = review.map((s) => { const start = running; running += s.shots.length; return start; });
  return (
    <div className="flex min-h-0 flex-1 flex-col p-3" data-script-review>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-bold text-ink">AI 拆镜结果（{review.length} 场 · {running} 镜）</p>
        <span className="text-[11px] text-ink-floor">预览不消耗积分</span>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
        {review.map((scene, i) => (
          <div key={i} className="rounded-lg border border-line-soft bg-surface-node/50 p-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ink">{scene.heading}</span>
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-ink-floor">{scene.shots.length} 镜</span>
                <button type="button" className="grid size-5 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink" onClick={() => onRemoveScene(i)} aria-label="移除此场"><X className="size-3" /></button>
              </div>
            </div>
            {scene.synopsis ? <p className="mb-1.5 text-[11px] leading-4 text-ink-muted">{scene.synopsis}</p> : null}
            <div className="space-y-1">
              {scene.shots.map((shot, j) => (
                <p key={j} className="text-[11px] leading-4 text-ink-soft">
                  <span className="font-bold tabular-nums">#{starts[i] + j + 1}</span> {shot.visual.slice(0, 60)}{shot.visual.length > 60 ? "…" : ""} <span className="text-ink-floor">({shot.durationSeconds}s)</span>
                </p>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex shrink-0 justify-end gap-2 pt-2">
        <Button type="button" variant="outline" size="sm" className="text-xs" onClick={onCancel}>取消</Button>
        <Button type="button" size="sm" className="text-xs" onClick={onConfirm}>{confirmLabel ?? "确认进入分镜"}</Button>
      </div>
    </div>
  );
}

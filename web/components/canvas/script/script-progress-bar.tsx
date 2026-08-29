"use client";

import { TriangleAlert } from "lucide-react";

/**
 * 全片进度状态条（替代线性六步引导：创作是迭代回路，只报状态不排步骤）。
 * 资产缺图是唯一保留的主动引导；点数字滚动到未完成镜头、成片切 Tab。
 */
export type ScriptProgressStats = {
  total: number;
  images: number;
  videos: number;
  voices: number;
  dialogue: number;
  staleScenes: number;
  missingAssets: number;
};

export function ScriptProgressBar({ stats, onJumpImages, onJumpVoices, onOpenFilm, onPrepareAssets }: {
  stats: ScriptProgressStats;
  onJumpImages: () => void;
  onJumpVoices: () => void;
  onOpenFilm: () => void;
  onPrepareAssets: () => void;
}) {
  if (stats.total === 0 && stats.missingAssets === 0) return null;
  const num = (value: number, done: boolean) => <span className={`font-bold tabular-nums ${done ? "text-accent-success" : "text-ink-floor"}`}>{value}</span>;
  return (
    <div className="shrink-0 px-3 pt-2" data-script-progress-bar>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg bg-surface-node px-2.5 py-1.5 text-[11px]">
        {stats.total > 0 ? (
          <>
            <span className="tabular-nums text-ink-muted"><b className="font-bold text-ink">{stats.total}</b> 镜</span>
            <button type="button" onClick={onJumpImages} className="text-ink-soft transition hover:text-ink" data-progress-metric="images" title="跳到首个未生成画面镜头">出图 {num(stats.images, stats.images >= stats.total)}</button>
            <button type="button" onClick={onOpenFilm} className="text-ink-soft transition hover:text-ink" data-progress-metric="videos">出视频 {num(stats.videos, stats.videos >= stats.total)}</button>
            {stats.dialogue > 0 ? (
              <button type="button" onClick={onJumpVoices} className="text-ink-soft transition hover:text-ink" data-progress-metric="voices" title="跳到首个未配音台词镜">配音 {num(stats.voices, stats.voices >= stats.dialogue)}</button>
            ) : null}
            <button type="button" onClick={onOpenFilm} className="text-ink-soft transition hover:text-ink">成片</button>
            {stats.staleScenes > 0 ? <span className="text-accent-warning">{stats.staleScenes} 场待重拆</span> : null}
          </>
        ) : null}
        {stats.missingAssets > 0 ? (
          <button type="button" onClick={onPrepareAssets} className="ml-auto flex shrink-0 items-center gap-1 text-accent-warning transition hover:text-accent-warning" data-progress-assets>
            <TriangleAlert className="size-3" />{stats.missingAssets} 个资产缺图 · 去准备
          </button>
        ) : null}
      </div>
    </div>
  );
}

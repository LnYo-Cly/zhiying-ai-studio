"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Clapperboard, Download, Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { pollFilmCompile, submitFilmCompile, type FilmCompileShot, type FilmCompileStatus } from "@/lib/zhiying/film-compile-api";
import { resolveAssetDeliveryUrls } from "@/lib/zhiying/canvas-media-persist";
import { FilmPreview } from "./film-preview";

/**
 * 成片 Tab：镜序清单（时间码/转场/就绪态）+ 整片预览 + 合成导出。
 * 接线点：script-panel 把 content.scenes 的 shots 摊平成 FilmShotRow[]（ready = 有 result 视频
 * 且可解析 assetId），onPatchTransition 回写 shot.continuityFromPrev，onJumpShot 定位缺镜的脚本/画布节点。
 */
export type FilmTransition = "cut" | "dissolve" | "match-cut";

export type FilmShotRow = {
  /** 全局镜号（排序键） */
  number: number;
  title: string;
  /** 该镜 result 视频画布节点（缺镜跳转用） */
  videoNodeId?: string;
  videoUrl?: string;
  /** result 视频的项目资产 id（合成提交用；无视频则缺） */
  assetId?: string;
  /** 秒：实测优先，无视频时用估算（行内标 ~） */
  durationSeconds: number;
  measured: boolean;
  transition: FilmTransition;
  ready: boolean;
};

/** mm:ss（00:00）时间码，tabular-nums 场景用。 */
export function formatTimecode(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** 后端只收 cut/dissolve；match-cut 属硬切家族。 */
export function compileTransition(transition: FilmTransition): "cut" | "dissolve" {
  return transition === "dissolve" ? "dissolve" : "cut";
}

/** 就绪且有 assetId 的镜才可合成；durationSeconds 只送实测值（估算交给后端探测）。 */
export function buildCompileShots(rows: FilmShotRow[]): FilmCompileShot[] {
  return rows
    .filter((row) => row.ready && row.assetId)
    .map((row) => ({
      assetId: row.assetId as string,
      transition: compileTransition(row.transition),
      ...(row.measured ? { durationSeconds: row.durationSeconds } : {}),
    }));
}

export function compileErrorText(status: Pick<FilmCompileStatus, "errorCode" | "errorMessage">): string {
  if (status.errorCode === "ffmpeg_unavailable") return "本机未安装 ffmpeg：可先预览整片或逐镜下载";
  return status.errorMessage || "合成失败，请稍后重试";
}

type ExportState =
  | { phase: "working"; label: string }
  | { phase: "succeeded"; url: string }
  | { phase: "failed"; text: string };

export function FilmTab({ projectId, rows, onPatchTransition, onJumpShot }: {
  /** 已保存项目才允许合成导出（本地画布禁用） */
  projectId?: string;
  rows: FilmShotRow[];
  onPatchTransition: (shotNumber: number, transition: "cut" | "dissolve") => void;
  onJumpShot: (row: FilmShotRow) => void;
}) {
  const sorted = useMemo(() => [...rows].sort((a, b) => a.number - b.number), [rows]);
  const readyRows = sorted.filter((row) => row.ready && row.videoUrl);
  const missing = sorted.length - readyRows.length;
  const totalSeconds = sorted.reduce((sum, row) => sum + row.durationSeconds, 0);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [exportState, setExportState] = useState<ExportState | null>(null);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const startCompile = async () => {
    if (!projectId || !mounted.current) return;
    setExportState({ phase: "working", label: "提交中…" });
    try {
      const submitted = await submitFilmCompile(projectId, buildCompileShots(sorted));
      const final = await pollFilmCompile(submitted.taskId, (status) => {
        if (mounted.current) setExportState({ phase: "working", label: status.status === "running" ? "合成中…" : "排队中…" });
      });
      if (!mounted.current) return;
      if (final.status === "succeeded") {
        // 成片后端已登记为项目资产：优先走投递链取下载 URL，解析失败回落裸存储 URI。
        let url = final.resultVideoUri ?? "";
        if (final.resultAssetId) {
          try {
            const [deliveryUrl] = await resolveAssetDeliveryUrls(projectId, [final.resultAssetId]);
            if (deliveryUrl) url = deliveryUrl;
          } catch { /* 回落 resultVideoUri */ }
        }
        if (mounted.current) setExportState({ phase: "succeeded", url });
      } else setExportState({ phase: "failed", text: compileErrorText(final) });
    } catch (error) {
      if (mounted.current) setExportState({ phase: "failed", text: error instanceof Error ? error.message : "提交失败，请重试" });
    }
  };

  let accumulated = 0;
  return (
    <div className="flex size-full min-h-0 flex-col" data-film-tab>
      <div className="flex items-center justify-between gap-2 border-b border-line-soft px-3 py-2">
        <p className="text-xs text-ink-muted">
          {sorted.length} 镜 · 约 <span className="tabular-nums">{formatTimecode(totalSeconds)}</span>
          {missing > 0 ? ` · ${missing} 镜缺视频` : ""}
        </p>
        <div className="flex gap-1.5">
          <Button type="button" size="sm" variant="outline" className="gap-1 text-xs" disabled={missing > 0 || readyRows.length === 0} onClick={() => setPreviewOpen(true)}>
            <Play className="size-3" /> 预览整片
          </Button>
          <Button type="button" size="sm" className="gap-1 text-xs" disabled={readyRows.length < 2 || !projectId} onClick={() => void startCompile()}>
            <Download className="size-3" /> 合成导出
          </Button>
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1 p-2">
          {sorted.length === 0 ? (
            <div className="grid place-items-center py-10 text-center">
              <Clapperboard className="mb-2 size-6 text-ink-floor" />
              <p className="text-sm font-bold text-ink">还没有镜头</p>
              <p className="mt-1 text-xs text-ink-muted">在分镜 Tab 生成镜头视频后，这里按镜序串成整片。</p>
            </div>
          ) : sorted.map((row) => {
            const start = accumulated;
            accumulated += row.durationSeconds;
            return (
              <div
                key={row.number}
                data-film-row={row.number}
                onClick={row.ready ? undefined : () => onJumpShot(row)}
                className={`flex items-center gap-2 rounded-lg border border-line-soft px-2.5 py-1.5 text-xs ${row.ready ? "bg-surface-node/60" : "cursor-pointer bg-rose-400/5 hover:bg-rose-400/10"}`}
              >
                <span className="w-10 shrink-0 tabular-nums text-ink-floor">{formatTimecode(start)}</span>
                <span className="min-w-0 flex-1 truncate text-ink">#{row.number} {row.title}</span>
                <span className={`shrink-0 tabular-nums ${row.measured ? "text-ink-muted" : "text-ink-floor"}`}>
                  {row.measured ? "" : "~"}{row.durationSeconds.toFixed(1)}s
                </span>
                {row.transition === "match-cut" ? (
                  <Badge variant="outline" className="shrink-0 text-[10px] text-ink-muted">承接上镜</Badge>
                ) : (
                  <Select
                    value={compileTransition(row.transition)}
                    onValueChange={(next) => { if (next) onPatchTransition(row.number, next as "cut" | "dissolve"); }}
                  >
                    <SelectTrigger className="h-6 w-[88px] text-[11px]" aria-label={`第${row.number}镜转场`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cut">硬切</SelectItem>
                      <SelectItem value="dissolve">叠化</SelectItem>
                    </SelectContent>
                  </Select>
                )}
                <Badge className={`shrink-0 text-[10px] ${row.ready ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : "border-rose-400/30 bg-rose-400/10 text-rose-300"}`}>
                  {row.ready ? "✓ 就绪" : "缺视频"}
                </Badge>
              </div>
            );
          })}
        </div>
      </ScrollArea>

      <FilmPreview open={previewOpen} onClose={() => setPreviewOpen(false)} rows={readyRows} />

      <Dialog open={exportState !== null} onOpenChange={(next) => { if (!next) setExportState(null); }}>
        {exportState ? (
          <DialogContent className="max-w-sm">
            <DialogHeader><DialogTitle>合成导出</DialogTitle></DialogHeader>
            {exportState.phase === "working" ? (
              <div className="flex flex-col gap-2 py-1">
                <div className="h-1.5 w-full overflow-hidden rounded bg-surface-input">
                  <div className="h-full w-1/3 animate-pulse rounded bg-sky-400/70" />
                </div>
                <p className="text-xs text-ink-muted">{exportState.label}</p>
              </div>
            ) : exportState.phase === "succeeded" ? (
              <div className="flex flex-col gap-3 py-1">
                <p className="text-xs font-semibold text-emerald-300">成片已生成</p>
                <a className="break-all text-xs text-sky-300 underline" href={exportState.url} download="film.mp4">下载成片 mp4</a>
                <p className="text-[11px] text-ink-floor">已自动存入项目素材库，可在素材面板复用。</p>
              </div>
            ) : (
              <p className="py-1 text-xs leading-5 text-rose-300">{exportState.text}</p>
            )}
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

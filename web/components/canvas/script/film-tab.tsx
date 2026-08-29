"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Clapperboard, Download, Music, Maximize2, Play, Scissors } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { pollFilmCompile, submitFilmCompile, type FilmAspectRatio, type FilmCompileShot, type FilmCompileStatus } from "@/lib/zhiying/film-compile-api";
import { resolveAssetDeliveryUrls } from "@/lib/zhiying/canvas-media-persist";
import { FilmPreview } from "./film-preview";
import { FilmTrack } from "./film-track";
import { buildSrt, filmAspectRatio } from "./film-tab-rows";
import { TimelineEditor, type TimelineProject } from "./smart-clip/timeline-ui";
import { canExportInBrowser, exportTimeline } from "@/lib/zhiying/timeline-export/export-timeline";

/**
 * 成片 Tab（时间轨道形态，参照即梦故事模式）：上=常驻播放器（整片串播/单镜，可切全屏），
 * 下=横向镜卡轨道（起始时间码细条 + 场头分隔卡 + 场内镜卡，拖拽重排）。
 * 接线点：script-panel 把 content.scenes 的 shots 摊平成 FilmShotRow[]（ready = 有 result 视频
 * 且可解析 assetId），onPatchTransition 回写 shot.continuityFromPrev，onJumpShot 定位缺镜的脚本/画布节点。
 *
 * 集成注记（script-panel 接线；prop 均可选，未接线时对应交互禁用）：
 * - onReorderShots(sceneId, fromIdx, toIdx)：该场 shots splice(from,1) 后 splice(to,0,…)，
 *   再 emit({ ...content, scenes: renumberShots(content.scenes) })（组内下标与 scene.shots 一致）。
 * - onReorderScenes(fromSceneId, toSceneId)：把 from 场整块移到 to 场下标处，同样 renumberShots 收尾。
 * - onPatchDuration(shotNumber, seconds)：按 number 找到 scene/shot 后
 *   patchShot(scene.id, shot.id, { durationSeconds: seconds })。
 * - content/audioNodes/title 为第三波接线 prop（缺省容错：无 content 按 16:9、无 audioNodes BGM 空列表）。
 */
export type FilmTransition = "cut" | "dissolve" | "match-cut";

export type FilmShotRow = {
  /** 全局镜号（排序键） */
  number: number;
  title: string;
  /** 所属场（轨道分组 + 场内重排寻址） */
  sceneId: string;
  sceneHeading: string;
  /** 该镜 result 视频画布节点（缺镜跳转用） */
  videoNodeId?: string;
  videoUrl?: string;
  /** result 视频的项目资产 id（合成提交用；无视频则缺） */
  assetId?: string;
  /** 该镜配音资产 id（可空：无配音用视频原声） */
  audioAssetId?: string;
  /** 台词（srt 导出用，可空串） */
  dialogue: string;
  /** 秒：实测优先，无视频时用估算（行内标 ~） */
  durationSeconds: number;
  measured: boolean;
  transition: FilmTransition;
  ready: boolean;
};

/** BGM Popover 候选（画布 audio 节点；assetId 缺失的不可选）。 */
export type FilmBgmOption = { nodeId: string; label: string; assetId?: string };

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
      ...(row.audioAssetId ? { audioAssetId: row.audioAssetId } : {}),
    }));
}

export function compileErrorText(status: Pick<FilmCompileStatus, "errorCode" | "errorMessage">): string {
  if (status.errorCode === "ffmpeg_unavailable") return "本机未安装 ffmpeg：可先预览整片，或安装 ffmpeg 后合成";
  return status.errorMessage || "合成失败，请稍后重试";
}

type ExportState =
  | { phase: "working"; label: string }
  | { phase: "succeeded"; url: string }
  | { phase: "failed"; text: string };

export function FilmTab({
  projectId, rows, content, audioNodes, title,
  onPatchTransition, onPatchDuration, onJumpShot, onReorderShots, onReorderScenes,
}: {
  /** 已保存项目才允许合成导出（本地画布禁用） */
  projectId?: string;
  rows: FilmShotRow[];
  /** 脚本 content（取画幅；缺省 16:9） */
  content?: { aspectRatio?: FilmAspectRatio } | null;
  /** 画布音频节点候选（BGM 选择；缺省无候选） */
  audioNodes?: FilmBgmOption[];
  /** 片名（srt 文件名） */
  title?: string;
  onPatchTransition: (shotNumber: number, transition: "cut" | "dissolve") => void;
  /** 轨道时长 spinbutton 回写（未接线时只读） */
  onPatchDuration?: (shotNumber: number, seconds: number) => void;
  onJumpShot: (row: FilmShotRow) => void;
  /** 场内镜序拖拽重排（未接线时禁用拖拽） */
  onReorderShots?: (sceneId: string, fromIdx: number, toIdx: number) => void;
  /** 场头卡整场左右移（未接线时禁用拖拽） */
  onReorderScenes?: (fromSceneId: string, toSceneId: string) => void;
}) {
  const sorted = useMemo(() => [...rows].sort((a, b) => a.number - b.number), [rows]);
  const readyRows = sorted.filter((row) => row.ready && row.videoUrl);
  const missing = sorted.length - readyRows.length;
  // 时间轴只累计就绪镜（与 srt/合成一致：缺镜不占时长）
  const totalSeconds = readyRows.reduce((sum, row) => sum + row.durationSeconds, 0);
  const ratio = filmAspectRatio(content ?? undefined);
  const bgmChoices = (audioNodes ?? []).filter((option) => option.assetId);
  const [bgmAssetId, setBgmAssetId] = useState<string | undefined>(undefined);
  const bgmLabel = bgmChoices.find((option) => option.assetId === bgmAssetId)?.label;

  const [single, setSingle] = useState<FilmShotRow | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [clipMode, setClipMode] = useState(false);
  const [exportState, setExportState] = useState<ExportState | null>(null);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const startCompile = async () => {
    if (!projectId || !mounted.current) return;
    setExportState({ phase: "working", label: "提交中…" });
    try {
      const submitted = await submitFilmCompile(projectId, buildCompileShots(sorted), {
        aspectRatio: ratio,
        bgmAssetId,
      });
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

  /** 导出 srt（写法参照 screenplay 的 Fountain 导出）。 */
  const exportSrt = () => {
    const url = URL.createObjectURL(new Blob([buildSrt(sorted)], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${(title?.trim() || "成片").replace(/[\\/:*?"<>|]/gu, "-").slice(0, 40) || "成片"}.srt`;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  /** 纯浏览器导出（WebCodecs 硬件编码，mediabunny）：探测→导出→下载 mp4。 */
  const exportFromTimeline = async (project: TimelineProject) => {
    setExportState({ phase: "working", label: "检测浏览器编码能力…" });
    try {
      if (!(await canExportInBrowser())) {
        setExportState({ phase: "failed", text: "当前浏览器不支持 WebCodecs 视频编码（需 Chrome/Edge 94+ 或 Safari 16.4+ 桌面版）。" });
        return;
      }
      const blob = await exportTimeline(project, (p) => {
        if (mounted.current) setExportState({ phase: "working", label: `${p.phase} ${Math.round(p.percent)}%` });
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${(title?.trim() || "成片").replace(/[\\/:*?"<>|]/gu, "-").slice(0, 40) || "成片"}.mp4`;
      anchor.click();
      URL.revokeObjectURL(url);
      if (mounted.current) setExportState({ phase: "succeeded", url: "" });
    } catch (error) {
      if (mounted.current) setExportState({ phase: "failed", text: error instanceof Error ? error.message : "导出失败，请重试" });
    }
  };
  const hasDialogue = readyRows.some((row) => row.dialogue.trim());
  const hasPreview = readyRows.length > 0;

  // 剪辑视图（浏览器剪辑器）：自带工具条/预览/轨道/检查器，替换本 Tab 主体；返回回轨道视图
  if (clipMode) {
    return (
      <TimelineEditor
        rows={sorted}
        aspectRatio={ratio}
        bgmOptions={bgmChoices}
        onExit={() => setClipMode(false)}
        onExport={(project: TimelineProject) => { void exportFromTimeline(project); }}
      />
    );
  }

  return (
    <div className="flex size-full min-h-0 flex-col" data-film-tab>
      {/* 工具条：画幅/计数 + BGM/字幕/全屏/合成 */}
      <div className="flex items-center justify-between gap-2 border-b border-line-soft px-3 py-2">
        <p className="flex items-center gap-1.5 text-xs text-ink-muted">
          <Badge variant="outline" className="tabular-nums text-[10px] text-ink-muted" data-film-ratio={ratio}>{ratio}</Badge>
          {sorted.length} 镜 · 约 <span className="tabular-nums">{formatTimecode(totalSeconds)}</span>
          {missing > 0 ? ` · ${missing} 镜缺视频` : ""}
        </p>
        <div className="flex gap-1.5">
          <Button type="button" size="sm" variant="outline" className="gap-1 text-xs" disabled={!hasPreview} onClick={() => setClipMode(true)} data-film-clip-edit>
            <Scissors className="size-3" /> 剪辑
          </Button>
          <Popover>
            <PopoverTrigger
              render={<Button type="button" size="sm" variant="outline" className={`max-w-[120px] gap-1 truncate text-xs ${bgmAssetId ? "border-accent-info/40 text-accent-info" : ""}`} aria-label="选择 BGM" />}
            >
              <Music className="size-3 shrink-0" /> <span className="truncate">{bgmLabel ?? "BGM"}</span>
            </PopoverTrigger>
            <PopoverContent className="w-56 gap-1" align="end">
              <p className="px-1 pb-1 text-[11px] font-bold text-ink-muted">全片背景音乐</p>
              {bgmChoices.length === 0 ? (
                <p className="px-1 py-1.5 text-[11px] text-ink-floor">画布暂无可选音频节点</p>
              ) : (
                <>
                  <Button type="button" size="sm" variant={bgmAssetId ? "ghost" : "secondary"} className="w-full justify-start text-xs" onClick={() => setBgmAssetId(undefined)}>无 BGM</Button>
                  {bgmChoices.map((option) => (
                    <Button
                      key={option.nodeId}
                      type="button"
                      size="sm"
                      variant={option.assetId === bgmAssetId ? "secondary" : "ghost"}
                      className="w-full justify-start truncate text-xs"
                      onClick={() => setBgmAssetId(option.assetId)}
                    >
                      {option.label}
                    </Button>
                  ))}
                </>
              )}
            </PopoverContent>
          </Popover>
          <Button type="button" size="sm" variant="outline" className="gap-1 text-xs" disabled={!hasDialogue} onClick={exportSrt}>
            导出字幕
          </Button>
          <Button type="button" size="sm" variant="outline" className="gap-1 text-xs" disabled={!hasPreview} onClick={() => { setSingle(null); setFullscreen(true); }} data-film-fullscreen>
            <Maximize2 className="size-3" /> 全屏预览
          </Button>
          <Button type="button" size="sm" className="gap-1 text-xs" disabled={readyRows.length < 2 || !projectId} onClick={() => void startCompile()}>
            <Download className="size-3" /> 合成导出
          </Button>
        </div>
      </div>

      {/* 播放器主区：无就绪镜给空态引导（跳首镜所在分镜卡） */}
      {hasPreview ? (
        <div className="min-h-0 flex-1 p-2">
          <FilmPreview
            rows={readyRows}
            single={single}
            fullscreen={fullscreen}
            onToggleFullscreen={() => setFullscreen((value) => !value)}
            onClearSingle={() => setSingle(null)}
          />
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 place-items-center p-2" data-film-empty>
          <div className="flex max-w-sm flex-col items-center text-center">
            <Clapperboard className="mb-3 size-10 text-ink-floor" aria-hidden />
            <p className="text-sm font-bold text-ink">还没有可播放的画面</p>
            <p className="mb-3 mt-1 text-xs leading-5 text-ink-muted">先在分镜 Tab 生成镜头视频，这里会按镜序串成整片并支持合成导出。</p>
            <Button
              type="button" size="sm" className="gap-1 text-xs"
              onClick={() => onJumpShot({ number: 1, title: "", sceneId: "", sceneHeading: "", dialogue: "", durationSeconds: 0, measured: false, transition: "cut", ready: false })}
            >
              <Play className="size-3" /> 去分镜 Tab 生成画面
            </Button>
          </div>
        </div>
      )}

      {/* 时间轨道（卡片条 + 场头分隔 + 拖拽重排） */}
      <FilmTrack
        rows={sorted}
        selectedNumber={single?.number}
        onPatchTransition={onPatchTransition}
        onPatchDuration={onPatchDuration}
        onReorderShots={onReorderShots}
        onReorderScenes={onReorderScenes}
        onSelect={(row) => setSingle((prev) => (prev?.number === row.number ? null : row))}
        onJumpShot={onJumpShot}
      />

      <Dialog open={exportState !== null} onOpenChange={(next) => { if (!next) setExportState(null); }}>
        {exportState ? (
          <DialogContent className="max-w-sm">
            <DialogHeader><DialogTitle>合成导出</DialogTitle></DialogHeader>
            {exportState.phase === "working" ? (
              <div className="flex flex-col gap-2 py-1">
                <div className="h-1.5 w-full overflow-hidden rounded bg-surface-input">
                  <div className="h-full w-1/3 animate-pulse rounded bg-accent-info/70" />
                </div>
                <p className="text-xs text-ink-muted">{exportState.label}</p>
              </div>
            ) : exportState.phase === "succeeded" ? (
              <div className="flex flex-col gap-3 py-1">
                <p className="text-xs font-semibold text-accent-success">成片已生成</p>
                {exportState.url ? <a className="break-all text-xs text-accent-info underline" href={exportState.url} download="film.mp4">下载成片 mp4</a> : null}
                <p className="text-[11px] text-ink-floor">{exportState.url ? "已自动存入项目素材库，可在素材面板复用。" : "浏览器本地导出完成，文件已下载。"}</p>
              </div>
            ) : (
              <p className="py-1 text-xs leading-5 text-accent-danger">{exportState.text}</p>
            )}
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

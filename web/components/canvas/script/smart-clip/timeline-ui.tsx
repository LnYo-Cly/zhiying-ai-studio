"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Download, Music } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { FilmAspectRatio } from "@/lib/zhiying/film-compile-api";
import { formatTimecode, type FilmBgmOption, type FilmShotRow } from "../film-tab";
import { PreviewPlayer } from "./preview-player";
import { TimelineCanvas } from "./timeline-canvas";
import { TimelineInspector } from "./timeline-inspector";
import { createTimelineFromRows, removeClip, setBgm, timelineDuration, type TimelineProject, type TimelineSelection } from "./timeline-model";

/**
 * 浏览器剪辑器（smart-clip 真身·上半部）：工具条 + 预览 + 时间轨道 + 检查器。
 * project 从成片镜序行一次性初始化后全程本地编辑（暂不回写镜头数据），导出管线经
 * onExport(project) 消费（未接线时按钮禁用）。播放头由预览 rAF 直写轨道 DOM。
 */
export type { TimelineProject } from "./timeline-model";

export function TimelineEditor({ rows, aspectRatio, bgmOptions, onExit, onExport }: {
  /** 成片镜序行（进入剪辑视图时初始化时间线） */
  rows: FilmShotRow[];
  aspectRatio: FilmAspectRatio;
  /** 画布音频节点候选（BGM 选择；缺省无候选） */
  bgmOptions?: FilmBgmOption[];
  onExit: () => void;
  /** 导出占位：导出管线接线后消费当前 project */
  onExport?: (project: TimelineProject) => void;
}) {
  const [project, setProject] = useState<TimelineProject>(() => createTimelineFromRows(rows, aspectRatio));
  const [selection, setSelection] = useState<TimelineSelection>(null);
  const [zoom, setZoom] = useState(60);
  const [seek, setSeek] = useState({ t: 0, nonce: 0 });
  const playheadRef = useRef<HTMLDivElement>(null);
  const pxRef = useRef(zoom);
  pxRef.current = zoom;

  const duration = timelineDuration(project);
  const selectedClipId = selection?.kind === "clip" ? selection.id : undefined;
  const selectedClipIndex = selectedClipId ? project.clips.findIndex((clip) => clip.id === selectedClipId) : -1;
  const selectedClip = selectedClipIndex >= 0 ? project.clips[selectedClipIndex] : null;

  const movePlayhead = useCallback((t: number) => {
    playheadRef.current?.style.setProperty("transform", `translateX(${(t * pxRef.current).toFixed(1)}px)`);
  }, []);
  const handleZoom = useCallback((px: number) => setZoom(px), []);
  const handleSeek = useCallback((t: number) => setSeek((prev) => ({ t, nonce: prev.nonce + 1 })), []);

  // Delete/Backspace 删除选中（焦点在输入控件内除外）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable=true]")) return;
      if (selection?.kind === "clip") {
        setProject((prev) => removeClip(prev, selection.id));
        setSelection(null);
      } else if (selection?.kind === "bgm") {
        setProject((prev) => setBgm(prev, undefined));
        setSelection(null);
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selection]);

  // BGM 候选只有 assetId/label（无投递 URL）：先落资产引用，预览原声、导出走资产链
  const chooseBgm = (option?: FilmBgmOption) => {
    setSelection({ kind: "bgm" });
    setProject((prev) => setBgm(prev, option?.assetId
      ? { id: `bgm_${option.assetId}`, assetId: option.assetId, srcUrl: "", volume: 0.6, loop: true, offsetMs: 0 }
      : undefined));
  };
  const bgmLabel = project.bgm ? bgmOptions?.find((option) => option.assetId === project.bgm?.assetId)?.label : undefined;

  return (
    <div className="flex size-full min-h-0 flex-col" data-timeline-editor>
      {/* 工具条：返回 + 时长/画幅 + BGM + 导出占位 */}
      <div className="flex shrink-0 items-center gap-2 border-b border-line-soft px-2 py-1.5" data-timeline-toolbar>
        <Button type="button" size="sm" variant="ghost" className="gap-1 text-xs" onClick={onExit} data-timeline-exit>
          <ArrowLeft className="size-3.5" /> 返回轨道
        </Button>
        <span className="text-xs font-bold text-ink">剪辑台</span>
        <Badge variant="outline" className="tabular-nums text-[10px] text-ink-muted" data-timeline-duration={formatTimecode(duration)}>{formatTimecode(duration)}</Badge>
        <Badge variant="outline" className="text-[10px] text-ink-muted" data-timeline-ratio={project.aspectRatio}>{project.aspectRatio}</Badge>
        <div className="min-w-0 flex-1" />
        <Popover>
          <PopoverTrigger
            render={
              <Button
                type="button" size="sm" variant="outline"
                className={`max-w-[120px] gap-1 truncate text-xs ${project.bgm ? "border-accent-info/40 text-accent-info" : ""}`}
                aria-label="选择 BGM"
              />
            }
          >
            <Music className="size-3 shrink-0" /> <span className="truncate">{bgmLabel ?? "BGM"}</span>
          </PopoverTrigger>
          <PopoverContent className="w-56 gap-1" align="end">
            <p className="px-1 pb-1 text-[11px] font-bold text-ink-muted">全片背景音乐</p>
            {(bgmOptions ?? []).length === 0 ? (
              <p className="px-1 py-1.5 text-[11px] text-ink-floor">画布暂无可选音频节点</p>
            ) : (
              <>
                <Button type="button" size="sm" variant={project.bgm ? "ghost" : "secondary"} className="w-full justify-start text-xs" onClick={() => chooseBgm(undefined)}>无 BGM</Button>
                {(bgmOptions ?? []).map((option) => (
                  <Button
                    key={option.nodeId}
                    type="button" size="sm"
                    variant={option.assetId && option.assetId === project.bgm?.assetId ? "secondary" : "ghost"}
                    className="w-full justify-start truncate text-xs"
                    onClick={() => chooseBgm(option)}
                  >
                    {option.label}
                  </Button>
                ))}
              </>
            )}
          </PopoverContent>
        </Popover>
        <Button
          type="button" size="sm" className="gap-1 text-xs"
          disabled={!onExport || project.clips.length === 0}
          onClick={() => onExport?.(project)}
          data-timeline-export
        >
          <Download className="size-3" /> 导出成片
        </Button>
      </div>

      {/* 主区：左=预览+轨道画布，右=检查器 */}
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <PreviewPlayer project={project} seekSignal={seek} onPlayheadMove={movePlayhead} />
          <TimelineCanvas
            project={project}
            pxPerSec={zoom}
            selectedClipId={selectedClipId}
            bgmSelected={selection?.kind === "bgm"}
            playheadRef={playheadRef}
            onSelect={setSelection}
            onProjectChange={setProject}
            onSeek={handleSeek}
            onZoom={handleZoom}
          />
        </div>
        <TimelineInspector
          project={project}
          clip={selectedClip}
          clipIndex={selectedClipIndex}
          bgmSelected={selection?.kind === "bgm"}
          onProjectChange={setProject}
          onSelect={setSelection}
        />
      </div>
    </div>
  );
}

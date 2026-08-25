"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, Pause, Play, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { FilmShotRow } from "./film-tab";

/**
 * 成片播放器：成片 Tab 常驻主区（黑底 letterbox），onToggleFullscreen 切全屏 Dialog。
 * 整片模式按行序串播，onEnded 进下一镜；dissolve 交叉 = 相邻双 video opacity 过渡 500ms。
 * 单镜模式（single）只播指定镜、隐藏前后镜导航；含配音镜右上角标（预览播视频原声，配音轨在合成产物）。
 */
export function FilmPreview({ rows, single, fullscreen, onToggleFullscreen, onClearSingle }: {
  /** 就绪镜行（整片模式播放列表） */
  rows: FilmShotRow[];
  /** 单镜模式指定行；null/undefined = 整片模式 */
  single?: FilmShotRow | null;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  /** 单镜模式回整片（整片模式不渲染） */
  onClearSingle?: () => void;
}) {
  const playlist = single ? [single] : rows;
  const resetKey = single ? `single-${single.number}` : "full";
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);

  // 切模式/换镜重置：从头播（key 变化连带 remount video，src 随之清理）
  useEffect(() => {
    setIndex(0);
    setPlaying(true);
  }, [resetKey]);

  useEffect(() => {
    videos.current.forEach((video, i) => {
      if (!video) return;
      if (i === index && playing) void video.play().catch(() => undefined);
      else {
        video.pause();
        if (i < index) video.currentTime = 0;
      }
    });
  }, [index, playing, resetKey]);

  const advance = (next: number) => setIndex(Math.max(0, Math.min(playlist.length - 1, next)));
  const current = playlist[index];

  const stage = (
    <div className="relative size-full overflow-hidden bg-black" data-film-player={resetKey}>
      {playlist.map((row, i) => (
        <video
          key={`${resetKey}-${row.number}`}
          ref={(element) => { videos.current[i] = element; }}
          src={row.videoUrl}
          className="absolute inset-0 size-full object-contain"
          style={{
            opacity: i === index ? 1 : 0,
            // 出场方向跟随下一镜的转场，进场跟随自身转场，两个方向都正确
            transition: `opacity ${row.transition === "dissolve" || playlist[i + 1]?.transition === "dissolve" ? 500 : 0}ms`,
          }}
          playsInline
          onEnded={() => (i === playlist.length - 1 ? setPlaying(false) : advance(i + 1))}
        />
      ))}
      <div className="pointer-events-none absolute left-3 top-2.5 flex items-center gap-1.5 text-xs text-white/70">
        {single ? <Badge variant="outline" className="border-white/30 px-1.5 text-[10px] text-white/80">单镜</Badge> : null}
        <span className="truncate">{single ? "单镜" : "整片"} · #{current?.number} {current?.title}</span>
      </div>
      {current?.audioAssetId ? (
        <span className="pointer-events-none absolute right-3 top-2.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/80" data-film-voiced>
          含配音 · 预览为视频原声
        </span>
      ) : null}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-gradient-to-t from-black/80 to-transparent p-2.5">
        {!single ? (
          <>
            <Button type="button" variant="ghost" size="sm" className="text-white/90 hover:bg-white/10" onClick={() => advance(index - 1)} aria-label="上一镜" disabled={index === 0}>
              <ChevronLeft className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="sm" className="text-white/90 hover:bg-white/10" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "暂停" : "播放"}>
              {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
            </Button>
            <Button type="button" variant="ghost" size="sm" className="text-white/90 hover:bg-white/10" onClick={() => advance(index + 1)} aria-label="下一镜" disabled={index === playlist.length - 1}>
              <ChevronRight className="size-4" />
            </Button>
            <span className="ml-1 tabular-nums text-xs text-white/80">#{current?.number ?? 0} / {playlist.length}</span>
          </>
        ) : (
          <>
            <Button type="button" variant="ghost" size="sm" className="text-white/90 hover:bg-white/10" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "暂停" : "播放"}>
              {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
            </Button>
            <Button type="button" variant="ghost" size="sm" className="text-xs text-white/90 hover:bg-white/10" onClick={() => onClearSingle?.()}>
              回整片
            </Button>
          </>
        )}
        <Button
          type="button" variant="ghost" size="sm"
          className="absolute right-2 text-white/90 hover:bg-white/10"
          onClick={onToggleFullscreen}
          aria-label={fullscreen ? "关闭全屏" : "全屏预览"}
        >
          {fullscreen ? <X className="size-4" /> : <Maximize2 className="size-4" />}
        </Button>
      </div>
    </div>
  );

  if (fullscreen) {
    return (
      <Dialog open onOpenChange={(next) => { if (!next) onToggleFullscreen(); }}>
        <DialogContent className="h-dvh w-screen max-w-none border-none bg-black p-0 sm:max-w-none">
          <DialogTitle className="sr-only">整片预览</DialogTitle>
          {stage}
        </DialogContent>
      </Dialog>
    );
  }
  return <div className="size-full overflow-hidden rounded-lg border border-line-soft bg-black">{stage}</div>;
}

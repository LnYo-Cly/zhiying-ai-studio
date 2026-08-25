"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { FilmShotRow } from "./film-tab";

/**
 * 整片预览：全屏 Dialog 内 video 序列按行序串播，onEnded 进下一镜。
 * dissolve 交叉 = 相邻双 video opacity 过渡 500ms（absolute 叠放）；cut 直切。
 * Dialog 关闭即卸载 video（src 随之清理），重新打开从头播。
 */
export function FilmPreview({ open, onClose, rows }: {
  open: boolean;
  onClose: () => void;
  rows: FilmShotRow[];
}) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);

  useEffect(() => {
    if (open) {
      setIndex(0);
      setPlaying(true);
      videos.current = [];
    }
  }, [open]);

  useEffect(() => {
    videos.current.forEach((video, i) => {
      if (!video) return;
      if (i === index && playing) void video.play().catch(() => undefined);
      else {
        video.pause();
        if (i < index) video.currentTime = 0;
      }
    });
  }, [index, playing, open]);

  const advance = (next: number) => setIndex(Math.max(0, Math.min(rows.length - 1, next)));

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      {open ? (
        <DialogContent className="h-dvh w-screen max-w-none sm:max-w-none border-none bg-black p-0">
          <DialogTitle className="sr-only">整片预览</DialogTitle>
          <div className="relative size-full overflow-hidden bg-black">
            {rows.map((row, i) => (
              <video
                key={row.number}
                ref={(element) => { videos.current[i] = element; }}
                src={row.videoUrl}
                className="absolute inset-0 size-full object-contain"
                style={{
                  opacity: i === index ? 1 : 0,
                  // 出场方向跟随下一镜的转场，进场跟随自身转场，两个方向都正确
                  transition: `opacity ${row.transition === "dissolve" || rows[i + 1]?.transition === "dissolve" ? 500 : 0}ms`,
                }}
                playsInline
                onEnded={() => (i === rows.length - 1 ? setPlaying(false) : advance(i + 1))}
              />
            ))}
            <p className="pointer-events-none absolute left-4 top-3 text-xs text-white/70">
              整片预览 · #{rows[index]?.number} {rows[index]?.title}
            </p>
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-gradient-to-t from-black/80 to-transparent p-3">
              <Button type="button" variant="ghost" size="sm" className="text-white/90 hover:bg-white/10" onClick={() => advance(index - 1)} aria-label="上一镜" disabled={index === 0}>
                <ChevronLeft className="size-4" />
              </Button>
              <Button type="button" variant="ghost" size="sm" className="text-white/90 hover:bg-white/10" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "暂停" : "播放"}>
                {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
              </Button>
              <Button type="button" variant="ghost" size="sm" className="text-white/90 hover:bg-white/10" onClick={() => advance(index + 1)} aria-label="下一镜" disabled={index === rows.length - 1}>
                <ChevronRight className="size-4" />
              </Button>
              <span className="ml-2 tabular-nums text-xs text-white/80">#{rows[index]?.number ?? 0} / {rows.length}</span>
              <Button type="button" variant="ghost" size="sm" className="absolute right-3 text-white/90 hover:bg-white/10" onClick={onClose} aria-label="关闭预览">
                <X className="size-4" />
              </Button>
            </div>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

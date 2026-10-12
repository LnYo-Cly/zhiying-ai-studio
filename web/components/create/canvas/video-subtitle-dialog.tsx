"use client";

import { useCallback, useRef, useState } from "react";
import { Download } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { serializeSrt } from "@/lib/zhiying/srt";
import type { Transcript, TranscriptSegment } from "@/lib/zhiying/transcription";
import type { TranscriptionIO } from "../hooks/use-transcription";
import { TranscriptPanel } from "../transcript-panel";

/** 当前播放秒命中的字幕段（影策 activeEntry 同款语义）。 */
export function activeSubtitleSegment(segments: TranscriptSegment[], seconds: number): TranscriptSegment | undefined {
  return segments.find((segment) => seconds >= segment.start && seconds < segment.end);
}

/**
 * 视频字幕 dialog（影策 canvas-subtitle-dialog 对照之知影版）：
 * 预览 + 字幕叠层 + 转写面板（开始转写/点段seek）+ SRT 导出。
 * AI 关键词高亮与样式编辑不跟（需后端任务链）；转写走既有 transcription-v1。
 */
export function VideoSubtitleDialog({
  node,
  onClose,
  io,
}: {
  node: WorkflowNode;
  onClose: () => void;
  io?: TranscriptionIO;
}) {
  const content = node.content?.kind === "video" ? node.content : null;
  const videoUrl = content?.videoUrl ?? null;
  const assetId = content?.assetIds?.[0] ?? null;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [transcript, setTranscript] = useState<Transcript | null>(null);

  const seek = useCallback((seconds: number) => {
    const video = videoRef.current;
    if (video) video.currentTime = seconds;
    setCurrentTime(seconds);
  }, []);

  const exportSrt = useCallback(() => {
    if (!transcript) return;
    const blob = new Blob([serializeSrt(transcript.segments)], { type: "text/srt;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${node.title || "字幕"}.srt`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [transcript, node.title]);

  const active = transcript ? activeSubtitleSegment(transcript.segments, currentTime) : undefined;

  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        showCloseButton
        data-video-subtitle-dialog
        className="flex h-[min(88dvh,760px)] w-[min(1020px,calc(100vw-24px))] max-w-none flex-col overflow-hidden rounded-[16px] border border-line-strong bg-surface-toolbar p-0 shadow-pop sm:max-w-none"
      >
        <DialogTitle className="sr-only">{`字幕 ${node.title}`}</DialogTitle>
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line-soft px-5">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.14em] text-ink-floor">视频字幕</span>
          <h2 className="min-w-0 flex-1 truncate text-[15px] font-bold text-ink">{node.title}</h2>
          <Button size="sm" variant="outline" disabled={!transcript} onClick={exportSrt} data-subtitle-export title="导出 SRT 字幕文件">
            <Download className="size-3.5" />导出 SRT
          </Button>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-2">
          <div className="relative flex min-h-0 items-center justify-center bg-black/60 p-4">
            {videoUrl ? (
              <video
                ref={videoRef}
                src={videoUrl}
                controls
                playsInline
                className="max-h-full max-w-full rounded-lg"
                data-subtitle-preview
                onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
              />
            ) : (
              <p className="text-xs text-ink-muted">视频暂无可预览地址</p>
            )}
            {active ? (
              <p
                data-subtitle-overlay
                className="pointer-events-none absolute bottom-8 left-1/2 max-w-[80%] -translate-x-1/2 rounded bg-black/70 px-3 py-1.5 text-center text-sm leading-6 text-white"
              >
                {active.text}
              </p>
            ) : null}
          </div>
          <div className="min-h-0 border-t border-line-soft md:border-l md:border-t-0" data-subtitle-panel-wrap>
            {assetId ? (
              <TranscriptPanel assetId={assetId} onSeek={seek} onTranscriptChange={setTranscript} {...io} />
            ) : (
              <p className="p-4 text-xs text-ink-muted">该视频尚未入库，转写与字幕不可用。</p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

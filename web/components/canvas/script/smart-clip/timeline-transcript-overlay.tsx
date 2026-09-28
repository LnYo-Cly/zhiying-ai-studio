"use client";

import { useCallback } from "react";
import { TranscriptPanel } from "@/components/create/transcript-panel";
import type { TranscriptSegment } from "@/lib/zhiying/transcription";
import { removeSegmentFromTimeline, segmentStartOnTimeline } from "./transcript-segment-ops";
import type { TimelineProject, TimelineSelection } from "./timeline-model";

/**
 * 剪辑面转写浮层（transcription-v1 §4）：左缘 overlay，与右缘检查器镜像。
 * 绑定资产 = 选中 clip 的 assetId 优先，回落时间线上首个可转写（video/audio，非图片）clip；
 * 点段 → segmentStartOnTimeline 源媒体秒→时间轴秒 → onSeekTime 移动播放头；
 * 删段 → removeSegmentFromTimeline（整句劈除 + 磁吸闭合）→ onCommit 入历史栈。
 */
export function transcriptAssetIdOf(project: TimelineProject, selection: TimelineSelection): string | undefined {
  const clips = project.tracks.flatMap((track) =>
    track.kind === "caption" ? [] : track.clips.filter((clip) => clip.assetId && clip.mediaType !== "image"));
  return (clips.find((clip) => selection?.ids?.includes(clip.id)) ?? clips[0])?.assetId;
}

export function TimelineTranscriptOverlay({ project, selection, readOnly, onSeekTime, onCommit }: {
  project: TimelineProject;
  selection: TimelineSelection;
  readOnly?: boolean;
  /** 时间轴秒 → 播放头/预览 seek */
  onSeekTime: (seconds: number) => void;
  onCommit: (mutate: (project: TimelineProject) => TimelineProject) => void;
}) {
  const assetId = transcriptAssetIdOf(project, selection);

  const handleSeek = useCallback((sourceSeconds: number) => {
    if (!assetId) return;
    const t = segmentStartOnTimeline(project, assetId, sourceSeconds);
    if (t != null) onSeekTime(t);
  }, [assetId, project, onSeekTime]);

  const handleDelete = useCallback((segment: TranscriptSegment) => {
    if (!assetId) return;
    onCommit((p) => removeSegmentFromTimeline(p, assetId, { start: segment.start, end: segment.end }));
  }, [assetId, onCommit]);

  if (!assetId) {
    return (
      <div className="absolute inset-y-2 left-2 z-30 flex w-72 flex-col overflow-hidden rounded-xl border border-line-soft bg-surface-panel/95 shadow-pop backdrop-blur-xl" data-transcript-overlay>
        <p className="border-b border-line-soft px-3 py-2 text-xs font-bold text-ink">转写</p>
        <p className="p-3 text-[11px] leading-5 text-ink-floor">时间线上暂无可转写的视/音频片段。</p>
      </div>
    );
  }

  return (
    <div className="absolute inset-y-2 left-2 z-30 w-72 overflow-hidden rounded-xl border border-line-soft bg-surface-panel/95 shadow-pop backdrop-blur-xl" data-transcript-overlay>
      <TranscriptPanel
        key={assetId}
        assetId={assetId}
        readOnly={readOnly}
        onSeek={(seconds) => handleSeek(seconds)}
        onDeleteSegment={handleDelete}
      />
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, FileAudio, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import {
  formatSegmentTime,
  transcriptionErrorMessage,
  type TranscriptSegment,
} from "@/lib/zhiying/transcription";
import { useTranscription, type TranscriptionIO } from "./hooks/use-transcription";

/**
 * 转写面板（transcription-v1 §4 剪辑面落点）：按 assetId 自持 GET/POST 生命周期。
 * - 段行 = 原生 button：点按选中并回调 onSeek（秒，源媒体时间；时间轴换算用
 *   transcript-segment-ops.segmentStartOnTimeline），↑/↓ 键行间移动焦点；
 * - 删除钮悬停/聚焦出现，回调 onDeleteSegment（时间线映射由集成方 commit）；
 * - 空态给「开始转写」、错误态按错误码出友好文案 + 重试，重转中 busy 禁用。
 */
export function TranscriptPanel({
  assetId,
  readOnly,
  onSeek,
  onDeleteSegment,
  onTranscriptChange,
  fetchTranscript,
  runTranscription,
}: {
  assetId: string;
  readOnly?: boolean;
  /** 点段 → 源媒体秒 */
  onSeek?: (seconds: number, segment: TranscriptSegment) => void;
  /** 段删除 → 集成方映到时间线（removeSegmentFromTimeline） */
  onDeleteSegment?: (segment: TranscriptSegment) => void;
  /** 转写数据变化 → 外层（字幕叠层/SRT导出） */
  onTranscriptChange?: (transcript: import("@/lib/zhiying/transcription").Transcript | null) => void;
} & TranscriptionIO) {
  const { status, transcript, error, busy, reload, transcribe } = useTranscription(assetId, { fetchTranscript, runTranscription });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const canEdit = !readOnly;
  useEffect(() => { onTranscriptChange?.(transcript); }, [transcript, onTranscriptChange]);

  const pick = (segment: TranscriptSegment) => {
    setSelectedId(segment.id);
    onSeek?.(segment.start, segment);
  };

  const handleListKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-segment-row]"));
    const index = rows.indexOf(e.target as HTMLElement);
    if (index < 0) return;
    rows[(index + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length]?.focus();
    e.preventDefault();
  };

  return (
    <aside className="flex size-full min-h-0 flex-col" data-transcript-panel data-state={status}>
      <div className="flex shrink-0 items-center gap-1.5 border-b border-line-soft px-3 py-2">
        <p className="text-xs font-bold text-ink">转写</p>
        {status === "ready" && transcript ? (
          <>
            <Badge variant="outline" className="tabular-nums text-[11px] text-ink-muted">{transcript.segments.length} 段</Badge>
            <Badge variant="outline" className="tabular-nums text-[11px] text-ink-muted">{formatSegmentTime(transcript.duration)}</Badge>
            {transcript.language ? <Badge variant="outline" className="text-[11px] text-ink-muted">{transcript.language}</Badge> : null}
            {transcript.model ? <Badge variant="outline" className="max-w-28 truncate text-[11px] text-ink-floor" title={transcript.model}>{transcript.model}</Badge> : null}
          </>
        ) : null}
        <div className="min-w-0 flex-1" />
        {status === "ready" && canEdit ? (
          <Button type="button" size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-[11px]" disabled={busy} onClick={transcribe} data-transcript-retranscribe title="重新转写（整份覆盖现有结果）">
            {busy ? <Spinner className="size-3" /> : <RefreshCw className="size-3" />} 重新转写
          </Button>
        ) : null}
      </div>

      {status === "loading" ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-xs text-ink-muted" data-transcript-loading>
          <Spinner /> 加载转写…
        </div>
      ) : null}

      {status === "error" ? (
        <Empty className="flex-1 border-0" data-transcript-error>
          <EmptyMedia variant="icon"><AlertTriangle /></EmptyMedia>
          <EmptyTitle className="text-xs">转写不可用</EmptyTitle>
          <EmptyDescription className="text-[11px]">{transcriptionErrorMessage(error)}</EmptyDescription>
          <EmptyContent>
            <Button type="button" size="sm" variant="outline" onClick={reload} data-transcript-retry>重试</Button>
          </EmptyContent>
        </Empty>
      ) : null}

      {status === "empty" ? (
        <Empty className="flex-1 border-0" data-transcript-empty>
          <EmptyMedia variant="icon"><FileAudio /></EmptyMedia>
          <EmptyTitle className="text-xs">暂无转写</EmptyTitle>
          <EmptyDescription className="text-[11px]">对素材语音转写后，可点段定位播放头、按整句从时间线删除。</EmptyDescription>
          <EmptyContent>
            {canEdit ? (
              <Button type="button" size="sm" disabled={busy} onClick={transcribe} data-transcript-start>
                {busy ? <Spinner className="size-3" /> : null} {busy ? "转写中（最长约 2 分钟）…" : "开始转写"}
              </Button>
            ) : null}
          </EmptyContent>
        </Empty>
      ) : null}

      {status === "ready" && transcript ? (
        <>
          {error ? (
            <p className="mx-3 mt-2 flex items-center gap-1.5 rounded-md bg-accent-danger/10 px-2 py-1.5 text-[11px] text-accent-danger" data-transcript-banner>
              <AlertTriangle className="size-3 shrink-0" /> {transcriptionErrorMessage(error)}
            </p>
          ) : null}
          <ScrollArea className="min-h-0 flex-1">
            <ul className="flex flex-col gap-0.5 p-2" data-transcript-segments onKeyDown={handleListKey}>
              {transcript.segments.map((segment) => (
                <TranscriptSegmentRow
                  key={segment.id}
                  segment={segment}
                  selected={segment.id === selectedId}
                  canDelete={canEdit && Boolean(onDeleteSegment)}
                  onPick={() => pick(segment)}
                  onDelete={() => onDeleteSegment?.(segment)}
                />
              ))}
            </ul>
          </ScrollArea>
        </>
      ) : null}
    </aside>
  );
}

function TranscriptSegmentRow({ segment, selected, canDelete, onPick, onDelete }: {
  segment: TranscriptSegment;
  selected: boolean;
  canDelete: boolean;
  onPick: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="group relative">
      <button
        type="button"
        data-segment-row
        data-segment-id={segment.id}
        data-selected={selected || undefined}
        onClick={onPick}
        className={cn(
          "flex w-full flex-col gap-0.5 rounded-md py-1.5 pl-2 pr-8 text-left transition-colors",
          "hover:bg-surface-input/60 focus-visible:bg-surface-input/60 focus-visible:outline-none",
          selected && "bg-surface-input text-ink",
        )}
      >
        <span className="flex items-center gap-1.5">
          {segment.speaker ? (
            <Badge variant="secondary" className="h-4 px-1.5 text-[11px]">说话人 {segment.speaker}</Badge>
          ) : null}
          <span className="tabular-nums text-[11px] text-ink-floor">
            {formatSegmentTime(segment.start)}–{formatSegmentTime(segment.end)}
          </span>
        </span>
        <span className="line-clamp-2 text-[11px] leading-4 text-ink-muted">{segment.text}</span>
      </button>
      {canDelete ? (
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={`删除片段 ${formatSegmentTime(segment.start)}`}
          data-segment-delete={segment.id}
          onClick={onDelete}
          className={cn(
            "absolute right-1 top-1 text-accent-danger opacity-0 transition-opacity hover:bg-accent-danger/10",
            "group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100",
          )}
        >
          <Trash2 className="size-3" />
        </Button>
      ) : null}
    </li>
  );
}

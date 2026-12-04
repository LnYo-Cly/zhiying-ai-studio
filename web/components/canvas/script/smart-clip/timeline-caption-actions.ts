import { parseSrt, serializeSrt } from "@/lib/zhiying/srt";
import { addCaptionItem } from "./timeline-ops";
import { clipEnd, MIN_CLIP_SECONDS, type TimelineProject, type TimelineSelection } from "./timeline-model";

export type TimelineCommit = (mutate: (project: TimelineProject) => TimelineProject, tag?: string) => void;

/**
 * 「在 at 处加字幕」共用动作（字幕轨头 ⋯ / 检查器概览同一入口）：
 * addCaptionItem 落轨（无字幕轨时模型自动建），随后选中新建 clip ——
 * 检查器因选中自动浮出，文本框即编辑面（字幕文本进 clip.text）。
 */
export function addCaptionAt(commit: TimelineCommit, onSelect: (selection: TimelineSelection) => void, at: number, trackId?: string) {
  let addedId: string | undefined;
  commit((project) => {
    const before = new Set(project.tracks.flatMap((track) => track.clips.map((item) => item.id)));
    const next = addCaptionItem(project, { start: at, duration: 2, title: "新字幕", text: "" }, trackId);
    addedId = next.tracks.flatMap((track) => track.clips).find((item) => !before.has(item.id))?.id;
    return next;
  });
  if (addedId) onSelect({ kind: "clip", ids: [addedId] });
}

/**
 * 批量导入 .srt 字幕到指定字幕轨（或首条字幕轨）：
 * 全部落位合并为单次 commit（一步 Ctrl+Z 可整体撤销），并选中新导入的字幕片段。
 */
export function importSrtCaptions(
  commit: TimelineCommit,
  onSelect: (selection: TimelineSelection) => void,
  srtText: string,
  trackId?: string,
): number {
  const segments = parseSrt(srtText);
  if (!segments.length) return 0;

  let addedIds: string[] = [];
  commit((project) => {
    const before = new Set(project.tracks.flatMap((track) => track.clips.map((item) => item.id)));
    let next = project;
    for (const seg of segments) {
      const duration = Math.max(MIN_CLIP_SECONDS, seg.end - seg.start);
      const firstLine = seg.text.split("\n")[0]?.trim() || "字幕";
      next = addCaptionItem(
        next,
        { start: seg.start, duration, text: seg.text, title: firstLine.slice(0, 16) },
        trackId,
      );
    }
    addedIds = next.tracks.flatMap((track) => track.clips).filter((item) => !before.has(item.id)).map((item) => item.id);
    return next;
  });

  if (addedIds.length) onSelect({ kind: "clip", ids: addedIds });
  return addedIds.length;
}

/** 将指定字幕轨（缺省则合并全部字幕轨）导出为标准 .srt 文本。 */
export function serializeCaptionTrackSrt(project: TimelineProject, trackId?: string): string {
  const tracks = project.tracks.filter((track) => track.kind === "caption" && (!trackId || track.id === trackId));
  const clips = tracks
    .flatMap((track) => track.clips)
    .map((clip) => ({
      id: clip.id,
      start: clip.start,
      end: clipEnd(clip),
      text: (clip.text?.trim() || clip.title.trim()),
    }))
    .filter((seg) => seg.text.length > 0 && seg.end > seg.start)
    .sort((a, b) => a.start - b.start);
  return serializeSrt(clips);
}

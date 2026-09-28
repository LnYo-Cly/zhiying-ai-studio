import { addCaptionItem } from "./timeline-ops";
import type { TimelineProject, TimelineSelection } from "./timeline-model";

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

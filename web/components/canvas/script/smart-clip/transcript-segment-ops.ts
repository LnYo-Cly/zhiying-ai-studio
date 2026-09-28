import {
  clipEnd,
  findClip,
  MIN_CLIP_SECONDS,
  roundTime,
  trackOf,
  type TimelineProject,
  type TimelineTrack,
  type TrackClip,
} from "./timeline-model";
import { moveClips, removeClips, splitClipsAt, trimClip } from "./timeline-ops";

/**
 * 转写段删除 → 时间线映射（transcription-v1 §4）。
 * - TranscriptSegment.start/end 是「源媒体秒」；clip 的源内窗口是 [inPoint, outPoint]，
 *   时间轴位置 = clip.start + (源内秒 − inPoint)。clip↔资产映射字段 = TrackClip.assetId。
 * - 删除 = 对该 assetId 命中的每个 video/audio clip：中段 → splitClipsAt 劈开 +
 *   右残段头删，头/尾删 → trimClip，整段命中 → removeClips；
 *   之后本轨后续 clip 经 moveClips 左移删除时长完成磁吸闭合（既有 dissolve 窗保留）。
 * - 约束诚实面：劈切点落进相邻 clip 转场重叠窗时 splitClipsAt 拒绝，本 clip 跳过不硬切；
 *   locked 轨、image/caption 形态 clip、残端不足 MIN_CLIP_SECONDS 的碎条并入删除窗处理。
 */

const EPS = 1e-6;

export type SourceRange = { start: number; end: number };

/** clip 的有效媒体形态：缺省按轨 kind 推断（与 timeline-inspector 同一约定）。 */
function clipMediaType(track: TimelineTrack, clip: TrackClip): "video" | "audio" | "image" | "caption" {
  return clip.mediaType ?? (track.kind === "audio" ? "audio" : track.kind === "caption" ? "caption" : "video");
}

/**
 * 删除段时间区间命中的全部 clip 片段并磁吸闭合。
 * @param assetId 转写所属资产 id；仅处理 clip.assetId 命中的 video/audio clip。
 * @param range   源媒体秒区间（顺序不敏感，内部归一）。
 */
export function removeSegmentFromTimeline(project: TimelineProject, assetId: string, range: SourceRange): TimelineProject {
  const segStart = Math.min(range.start, range.end);
  const segEnd = Math.max(range.start, range.end);
  if (segEnd - segStart <= EPS) return project;
  // 快照命中 clip：split 产生的右残段源窗已在本次删除内被吃尽，无需再扫。
  const targets: string[] = [];
  for (const track of project.tracks) {
    if (track.locked) continue;
    for (const clip of track.clips) {
      if (clip.assetId !== assetId) continue;
      const mediaType = clipMediaType(track, clip);
      if (mediaType === "video" || mediaType === "audio") targets.push(clip.id);
    }
  }
  let next = project;
  for (const clipId of targets) next = cutClipSourceRange(next, clipId, segStart, segEnd);
  return next;
}

/** 点段 seek 的反映射：源媒体秒 → 首个覆盖它的同资产 clip 的时间轴秒；无命中返回 null。 */
export function segmentStartOnTimeline(project: TimelineProject, assetId: string, sourceSeconds: number): number | null {
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.assetId !== assetId) continue;
      const mediaType = clipMediaType(track, clip);
      if (mediaType !== "video" && mediaType !== "audio") continue;
      if (sourceSeconds >= clip.inPoint - EPS && sourceSeconds < clip.outPoint + EPS) {
        return roundTime(clip.start + Math.max(0, sourceSeconds - clip.inPoint));
      }
    }
  }
  return null;
}

function cutClipSourceRange(project: TimelineProject, clipId: string, segStart: number, segEnd: number): TimelineProject {
  const hit = findClip(project, clipId);
  if (!hit || hit.track.locked) return project;
  const { track, clip } = hit;
  let a = Math.max(segStart, clip.inPoint);
  let b = Math.min(segEnd, clip.outPoint);
  if (b - a <= EPS) return project;
  // 不足最短时长的残端并入删除窗（splitClipsAt 对两侧残段有同样的 ≥0.5s 钳制）。
  if (a - clip.inPoint < MIN_CLIP_SECONDS) a = clip.inPoint;
  if (clip.outPoint - b < MIN_CLIP_SECONDS) b = clip.outPoint;
  if (b - a <= EPS) return project;
  const tA = roundTime(clip.start + (a - clip.inPoint));
  const tB = roundTime(clip.start + (b - clip.inPoint));
  const removed = roundTime(tB - tA);
  if (removed <= EPS) return project;

  let next = project;
  if (a <= clip.inPoint + EPS && b >= clip.outPoint - EPS) {
    next = removeClips(next, [clip.id]);
  } else if (a <= clip.inPoint + EPS) {
    // 头删：trim 左缘推进到 b（clip 时间轴起点随之右移，磁吸时统一拉回）。
    next = trimClip(next, clip.id, { start: tB, inPoint: b });
  } else if (b >= clip.outPoint - EPS) {
    next = trimClip(next, clip.id, { outPoint: a });
  } else {
    next = splitClipsAt(next, tA, new Set([clip.id]));
    const right = rightFragmentAfterSplit(next, clip.id, tA);
    if (!right) return project; // 劈切点落入转场重叠窗被模型拒绝：跳过本 clip
    next = trimClip(next, right.id, { start: tB, inPoint: b });
  }
  return rippleClose(next, track.id, tA, removed);
}

/** splitClipsAt 生效判定：clip 出点收到 tA 即已劈开，右残段为同轨下一 clip。 */
function rightFragmentAfterSplit(project: TimelineProject, clipId: string, tA: number): TrackClip | null {
  const hit = findClip(project, clipId);
  if (!hit || Math.abs(clipEnd(hit.clip) - tA) > EPS) return null;
  return hit.track.clips[hit.clipIndex + 1] ?? null;
}

/** 磁吸闭合：本轨起点在删除窗内的 clip（含中段右残段）左移删除时长；转场窗经不变量钳制保留。 */
function rippleClose(project: TimelineProject, trackId: string, fromT: number, dt: number): TimelineProject {
  const track = trackOf(project, trackId);
  if (!track || track.locked) return project;
  const ids = track.clips.filter((clip) => clip.start >= fromT - EPS).map((clip) => clip.id);
  return ids.length ? moveClips(project, ids, -dt) : project;
}

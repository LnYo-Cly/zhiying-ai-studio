import type { FilmAspectRatio } from "@/lib/zhiying/film-compile-api";
import { toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";
import type { FilmShotRow } from "../film-tab";
import {
  DEFAULT_CLIP_SECONDS,
  DEFAULT_DISSOLVE_MS,
  MIN_CLIP_SECONDS,
  TRACK_KIND_LABELS,
  roundTime,
  timelineIssues,
  type TimelineProject,
  type TimelineTrack,
  type TrackClip,
  type TrackKind,
} from "./timeline-model";
import { createTrack, newClipId, normalizeTrackClips } from "./timeline-ops";

/**
 * 时间线 v2 装配/序列化：
 * - createTimelineFromRows：故事板镜序行 → video/audio/caption 三轨默认结构；
 * - parseTimeline：持久化文档 → v2 project（结构 + 不变量双校验，坏文档不落盘回显）；
 * - migrateTimelineDocument：旧 v1 单轨文档 → v2（clips 重排 start、bgm 落首条音频轨）。
 */

/** 镜序行 → 剪辑行源（时间线初始化/结构指纹共用）。 */
export type TimelineRowSource = Pick<FilmShotRow, "number" | "title" | "videoUrl" | "assetId" | "durationSeconds" | "transition" | "ready" | "videoNodeId">;

export function createTimelineFromRows(rows: TimelineRowSource[], aspectRatio: FilmAspectRatio): TimelineProject {
  const videoTrack = createTrack("video", "视频轨 1");
  const audioTrack = createTrack("audio", "音频轨 1");
  const captionTrack = createTrack("caption", "字幕轨 1");
  let cursor = 0;
  videoTrack.clips = rows
    .filter((row) => row.ready && row.videoUrl && row.assetId)
    .map((row, index) => {
      const duration = Math.max(MIN_CLIP_SECONDS, roundTime(row.durationSeconds) || MIN_CLIP_SECONDS);
      const clip: TrackClip = {
        id: `clip_${row.number}_${index}`,
        shotId: `shot_${row.number}`,
        sourceNodeId: row.videoNodeId,
        assetId: (row.assetId as string).replace(/^(ref_|frame_)/, ""),
        srcUrl: toBrowserAssetUrl(row.videoUrl as string),
        start: roundTime(cursor),
        inPoint: 0,
        outPoint: duration,
        transitionOut: row.transition === "dissolve" ? "dissolve" : "cut",
        transitionMs: DEFAULT_DISSOLVE_MS,
        title: row.title,
      };
      cursor += duration;
      if (clip.transitionOut === "dissolve") cursor -= clip.transitionMs / 1000;
      return clip;
    });
  return { aspectRatio, tracks: [videoTrack, audioTrack, captionTrack], version: 2 };
}

/** 故事板结构指纹：初始化时写入时间线条目，后续比对出「结构有更新」提示。 */
export function storyboardRowsKey(rows: TimelineRowSource[]): string {
  return JSON.stringify(
    rows
      .filter((row) => row.ready && row.videoUrl && row.assetId)
      .map((row) => [row.number, row.assetId, roundTime(row.durationSeconds), row.transition]),
  );
}

// ---- 序列化 / 反序列化 ----

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const TRACK_KINDS: TrackKind[] = ["video", "audio", "caption"];

function parseClip(value: unknown): TrackClip | null {
  if (!isRecord(value)) return null;
  const clip: TrackClip = {
    id: typeof value.id === "string" ? value.id : "",
    assetId: typeof value.assetId === "string" ? value.assetId.replace(/^(ref_|frame_)/, "") : "",
    srcUrl: typeof value.srcUrl === "string" ? toBrowserAssetUrl(value.srcUrl) : "",
    start: typeof value.start === "number" && Number.isFinite(value.start) ? roundTime(value.start) : Number.NaN,
    inPoint: typeof value.inPoint === "number" && Number.isFinite(value.inPoint) ? roundTime(value.inPoint) : 0,
    outPoint: typeof value.outPoint === "number" && Number.isFinite(value.outPoint) ? roundTime(value.outPoint) : Number.NaN,
    transitionOut: value.transitionOut === "dissolve" ? "dissolve" : "cut",
    transitionMs: typeof value.transitionMs === "number" ? value.transitionMs : DEFAULT_DISSOLVE_MS,
    title: typeof value.title === "string" ? value.title : "",
  };
  if (!clip.id || !Number.isFinite(clip.start) || !Number.isFinite(clip.outPoint)) return null;
  if (typeof value.shotId === "string") clip.shotId = value.shotId;
  if (typeof value.sourceNodeId === "string") clip.sourceNodeId = value.sourceNodeId;
  if (typeof value.volume === "number" && Number.isFinite(value.volume)) clip.volume = value.volume;
  if (typeof value.text === "string") clip.text = value.text;
  if (value.role === "bgm") clip.role = "bgm";
  if (value.mediaType === "video" || value.mediaType === "image" || value.mediaType === "audio") clip.mediaType = value.mediaType;
  return clip;
}

function parseTrack(value: unknown): TimelineTrack | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  const kind = TRACK_KINDS.find((item) => item === value.kind);
  if (!kind || !Array.isArray(value.clips)) return null;
  const clips = value.clips.map(parseClip);
  if (clips.some((clip) => clip === null)) return null;
  return {
    id: value.id,
    kind,
    name: typeof value.name === "string" ? value.name : TRACK_KIND_LABELS[kind],
    muted: value.muted === true,
    hidden: value.hidden === true,
    locked: value.locked === true,
    clips: clips as TrackClip[],
  };
}

/** v2 文档解析：结构合法 + 不变量通过才返回 project。 */
export function parseTimeline(value: unknown): TimelineProject | null {
  const raw = typeof value === "string" ? (() => { try { return JSON.parse(value) as unknown; } catch { return null; } })() : value;
  if (!isRecord(raw) || raw.version !== 2 || typeof raw.aspectRatio !== "string" || !Array.isArray(raw.tracks)) return null;
  const tracks = raw.tracks.map(parseTrack);
  if (tracks.some((track) => track === null)) return null;
  const project: TimelineProject = {
    aspectRatio: raw.aspectRatio as TimelineProject["aspectRatio"],
    tracks: tracks as TimelineTrack[],
    version: 2,
  };
  return timelineIssues(project).length ? null : project;
}

/**
 * 持久化/导入入口：v2 直读；v1（{version:1, clips[], bgm?}）迁移为
 * 视频轨顺序 clips + 首条音频轨上的 BGM clip + 空字幕轨。
 */
export function migrateTimelineDocument(value: unknown): TimelineProject | null {
  if (!isRecord(value)) return null;
  if (value.version === 2) return parseTimeline(value);
  if (value.version !== 1 || !Array.isArray(value.clips)) return null;
  const aspectRatio = (typeof value.aspectRatio === "string" ? value.aspectRatio : "16:9") as FilmAspectRatio;
  const videoTrack = createTrack("video", "视频轨 1");
  const audioTrack = createTrack("audio", "音频轨 1");
  const captionTrack = createTrack("caption", "字幕轨 1");
  let cursor = 0;
  const clips: TrackClip[] = [];
  for (const raw of value.clips as unknown[]) {
    if (!isRecord(raw)) continue;
    const inPoint = typeof raw.inPoint === "number" ? raw.inPoint : 0;
    const outPoint = typeof raw.outPoint === "number" ? raw.outPoint : inPoint + DEFAULT_CLIP_SECONDS;
    const clip: TrackClip = {
      id: typeof raw.id === "string" && raw.id ? raw.id : newClipId(),
      shotId: typeof raw.shotId === "string" ? raw.shotId : undefined,
      assetId: typeof raw.assetId === "string" ? raw.assetId.replace(/^(ref_|frame_)/, "") : "",
      srcUrl: typeof raw.srcUrl === "string" ? toBrowserAssetUrl(raw.srcUrl) : "",
      start: roundTime(cursor),
      inPoint,
      outPoint: Math.max(inPoint + MIN_CLIP_SECONDS, outPoint),
      transitionOut: raw.transitionOut === "dissolve" ? "dissolve" : "cut",
      transitionMs: typeof raw.transitionMs === "number" ? raw.transitionMs : DEFAULT_DISSOLVE_MS,
      title: typeof raw.title === "string" ? raw.title : "",
    };
    cursor += clip.outPoint - clip.inPoint;
    if (clip.transitionOut === "dissolve") cursor -= clip.transitionMs / 1000;
    clips.push(clip);
  }
  videoTrack.clips = normalizeTrackClips(clips);
  const bgm = isRecord(value.bgm) ? value.bgm : null;
  if (bgm && typeof bgm.srcUrl === "string") {
    const offset = typeof bgm.offsetMs === "number" ? bgm.offsetMs / 1000 : 0;
    audioTrack.clips = [{
      id: "clip_bgm_migrated",
      assetId: typeof bgm.assetId === "string" ? bgm.assetId.replace(/^(ref_|frame_)/, "") : "",
      srcUrl: toBrowserAssetUrl(bgm.srcUrl),
      start: Math.max(0, roundTime(offset)),
      inPoint: 0,
      outPoint: Math.max(cursor, MIN_CLIP_SECONDS),
      transitionOut: "cut",
      transitionMs: DEFAULT_DISSOLVE_MS,
      title: "BGM",
      volume: typeof bgm.volume === "number" ? bgm.volume : 0.6,
      role: "bgm",
    }];
  }
  const project: TimelineProject = { aspectRatio, tracks: [videoTrack, audioTrack, captionTrack], version: 2 };
  return timelineIssues(project).length ? null : project;
}

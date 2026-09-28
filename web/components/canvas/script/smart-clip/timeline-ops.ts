import {
  allowedOverlap,
  clipDuration,
  clipEnd,
  DEFAULT_CLIP_SECONDS,
  DEFAULT_DISSOLVE_MS,
  findClip,
  firstTrackOfKind,
  MAX_TRANSITION_MS,
  MIN_CLIP_SECONDS,
  MIN_TRANSITION_MS,
  roundTime,
  timelineDuration,
  TRACK_KIND_LABELS,
  trackOf,
  type TimelineProject,
  type TimelineTrack,
  type TrackClip,
  type TrackKind,
} from "./timeline-model";

/**
 * 时间线 v2 变更函数集合：全部纯返回新 project，落位前经 resolveClipStart /
 * normalizeTrackClips 收敛到不变量（同轨重叠仅限转场窗、start 单调、trim 合法）。
 * locked 轨一律拒绝写入（返回原 project）。
 */

export const newClipId = () => `clip_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const newTrackId = (kind: TrackKind) => `trk_${kind}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

const EPS = 1e-6;

export function createTrack(kind: TrackKind, name?: string): TimelineTrack {
  return { id: newTrackId(kind), kind, name: name ?? TRACK_KIND_LABELS[kind], muted: false, hidden: false, locked: false, clips: [] };
}

export function addTrack(project: TimelineProject, kind: TrackKind, name?: string): TimelineProject {
  const count = project.tracks.filter((track) => track.kind === kind).length;
  const track = createTrack(kind, name ?? `${TRACK_KIND_LABELS[kind]} ${count + 1}`);
  const lastOfKind = project.tracks.map((t, i) => (t.kind === kind ? i : -1)).filter((i) => i >= 0).pop();
  const tracks = [...project.tracks];
  tracks.splice(lastOfKind === undefined ? tracks.length : lastOfKind + 1, 0, track);
  return { ...project, tracks };
}

export function removeTrack(project: TimelineProject, trackId: string): TimelineProject {
  return project.tracks.some((track) => track.id === trackId) ? { ...project, tracks: project.tracks.filter((track) => track.id !== trackId) } : project;
}

export function setTrackFlag(project: TimelineProject, trackId: string, patch: Partial<Pick<TimelineTrack, "muted" | "hidden" | "locked" | "name">>): TimelineProject {
  return { ...project, tracks: project.tracks.map((track) => (track.id === trackId ? { ...track, ...patch } : track)) };
}

/**
 * 目标 start 钳制：与 others 中每个 clip 的重叠不得越过允许的转场窗
 * （self 在前看 self.transitionOut，self 在后看对方 transitionOut），
 * 越界时钳到最近的贴边位置；非相邻空间重叠同样按贴边收敛。
 */
export function resolveClipStart(others: TrackClip[], self: TrackClip, want: number): number {
  const dur = clipDuration(self);
  const feasible = (s: number) => others.every((other) => {
    const overlap = Math.min(s + dur, clipEnd(other)) - Math.max(s, other.start);
    if (overlap <= EPS) return true;
    const allowed = s <= other.start + EPS ? allowedOverlap(self) : allowedOverlap(other);
    return overlap <= allowed + EPS;
  });
  let start = Math.max(0, roundTime(want));
  for (let pass = 0; pass < 40; pass++) {
    if (feasible(start)) return roundTime(start);
    for (const other of others) {
      const overlap = Math.min(start + dur, clipEnd(other)) - Math.max(start, other.start);
      if (overlap <= EPS) continue;
      const allowed = start <= other.start + EPS ? allowedOverlap(self) : allowedOverlap(other);
      if (overlap <= allowed + EPS) continue;
      // 候选 = other 左贴边/右贴边；只收可行位（防不可行候选间振荡），按 want 就近取
      const candidates = [Math.max(0, roundTime(other.start - dur)), roundTime(clipEnd(other))];
      const ok = candidates.filter((s) => s >= 0 && feasible(s));
      const pool = ok.length ? ok : candidates.filter((s) => s >= 0);
      start = pool.reduce((best, s) => (Math.abs(s - want) < Math.abs(best - want) ? s : best), pool[0]);
      break;
    }
  }
  return roundTime(start);
}

/** 轨内排序 + 相邻重叠收敛：右 clip 越过左 clip 转场窗时向右推齐。 */
export function normalizeTrackClips(clips: TrackClip[]): TrackClip[] {
  const sorted = [...clips].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    const overlap = clipEnd(prev) - cur.start;
    if (overlap > allowedOverlap(prev) + EPS) {
      sorted[i] = { ...cur, start: Math.max(0, roundTime(clipEnd(prev) - allowedOverlap(prev))) };
    }
  }
  return sorted;
}

const replaceTrackClips = (project: TimelineProject, trackId: string, clips: TrackClip[]): TimelineProject => ({
  ...project,
  tracks: project.tracks.map((track) => (track.id === trackId ? { ...track, clips: normalizeTrackClips(clips) } : track)),
});

/** 单 clip 移动：同轨平移或跨轨（仅同 kind 目标轨；跨 kind/锁定目标回落源轨）。 */
export function moveClip(project: TimelineProject, clipId: string, to: { trackId?: string; start: number }): TimelineProject {
  return moveClips(project, [clipId], 0, to.trackId, { absoluteStarts: { [clipId]: to.start } });
}

/**
 * 批量平移：dt 为时间轴秒偏移（absoluteStarts 可按 clip 指定绝对落位）。
 * 多选组拖共用同一 dt；先按原 start 排序逐个落位，已落位 clip 参与后续钳制。
 */
export function moveClips(
  project: TimelineProject,
  clipIds: string[],
  dtSeconds: number,
  targetTrackId?: string,
  options?: { absoluteStarts?: Record<string, number> },
): TimelineProject {
  const idSet = new Set(clipIds);
  const moving: { clip: TrackClip; from: TimelineTrack }[] = [];
  for (const track of project.tracks) {
    if (track.locked) continue;
    for (const clip of track.clips) if (idSet.has(clip.id)) moving.push({ clip, from: track });
  }
  if (!moving.length) return project;
  const movingIds = new Set(moving.map((item) => item.clip.id));
  const tracks = project.tracks.map((track) => ({ ...track, clips: track.clips.filter((clip) => !movingIds.has(clip.id)) }));
  const target = targetTrackId ? tracks.find((track) => track.id === targetTrackId) : undefined;
  moving.sort((a, b) => a.clip.start - b.clip.start);
  for (const { clip, from } of moving) {
    const dest = target && !target.locked && target.kind === from.kind ? target : tracks.find((track) => track.id === from.id)!;
    const want = options?.absoluteStarts?.[clip.id] ?? clip.start + dtSeconds;
    const start = resolveClipStart(dest.clips, clip, want);
    dest.clips = normalizeTrackClips([...dest.clips, { ...clip, start }]);
  }
  return { ...project, tracks };
}

/** Ctrl 拖拽复制：每个 clip 克隆（新 id）落到 start+dt，落位仍走不变量钳制。 */
export function duplicateClips(project: TimelineProject, clipIds: string[], dtSeconds: number): TimelineProject {
  let next = project;
  const sources = clipIds
    .map((id) => findClip(next, id))
    .filter((hit): hit is NonNullable<typeof hit> => Boolean(hit))
    .sort((a, b) => a.clip.start - b.clip.start);
  for (const { clip, track } of sources) {
    const copy: TrackClip = { ...clip, id: newClipId(), start: roundTime(clip.start + dtSeconds) };
    next = addClipToTrack(next, track.id, copy);
  }
  return next;
}

/** 落位插入：start 经钳制后按序进轨（locked 轨拒绝）。 */
export function addClipToTrack(project: TimelineProject, trackId: string, clip: TrackClip): TimelineProject {
  const track = trackOf(project, trackId);
  if (!track || track.locked) return project;
  const start = resolveClipStart(track.clips, clip, clip.start);
  return replaceTrackClips(project, trackId, [...track.clips, { ...clip, start }]);
}

export function removeClips(project: TimelineProject, clipIds: string[]): TimelineProject {
  const idSet = new Set(clipIds);
  let changed = false;
  const tracks = project.tracks.map((track) => {
    const clips = track.clips.filter((clip) => !idSet.has(clip.id));
    if (clips.length === track.clips.length) return track;
    changed = true;
    return { ...track, clips };
  });
  return changed ? { ...project, tracks } : project;
}

/**
 * trim 窗口直改（钳制而非拒绝）：
 * - {start, inPoint} 同给 = 左缘拖动（窗口左缘随时间轴左缘走，out 锚定；in≥0、时长≥0.5、
 *   与前 clip 重叠不越其转场窗）；
 * - 仅 {outPoint} = 右缘（≤maxSource、时长≥0.5、与后 clip 重叠不越自身转场窗）；
 * - 仅 {inPoint} = 窗口入点编辑（out 锚定，inspector 用）。
 */
export function trimClip(
  project: TimelineProject,
  clipId: string,
  patch: { start?: number; inPoint?: number; outPoint?: number },
  maxSourceSeconds?: number,
): TimelineProject {
  const hit = findClip(project, clipId);
  if (!hit || hit.track.locked) return project;
  const { track, clipIndex, clip } = hit;
  const capOut = Math.max(maxSourceSeconds ?? Number.POSITIVE_INFINITY, MIN_CLIP_SECONDS);
  const prev = track.clips[clipIndex - 1];
  const next = track.clips[clipIndex + 1];

  if (patch.start !== undefined && patch.inPoint !== undefined) {
    const dxWant = patch.inPoint - clip.inPoint;
    const lower = Math.max(-clip.inPoint, -clip.start, prev ? clipEnd(prev) - allowedOverlap(prev) - clip.start : -clip.start);
    const dx = Math.min(Math.max(dxWant, lower), clipDuration(clip) - MIN_CLIP_SECONDS);
    const start = roundTime(clip.start + dx);
    const inPoint = roundTime(clip.inPoint + dx);
    return replaceTrackClips(project, track.id, track.clips.map((item, i) => (i === clipIndex ? { ...item, start, inPoint } : item)));
  }

  if (patch.outPoint !== undefined) {
    const endBound = next ? next.start + allowedOverlap(clip) - clip.start + clip.inPoint : capOut;
    const outPoint = roundTime(Math.min(Math.max(patch.outPoint, clip.inPoint + MIN_CLIP_SECONDS), capOut, Math.max(clip.inPoint + MIN_CLIP_SECONDS, endBound)));
    return replaceTrackClips(project, track.id, track.clips.map((item, i) => (i === clipIndex ? { ...item, outPoint } : item)));
  }

  if (patch.inPoint !== undefined) {
    const inPoint = roundTime(Math.min(Math.max(patch.inPoint, 0), clip.outPoint - MIN_CLIP_SECONDS, Math.max(0, capOut - MIN_CLIP_SECONDS)));
    return replaceTrackClips(project, track.id, track.clips.map((item, i) => (i === clipIndex ? { ...item, inPoint } : item)));
  }
  return project;
}

/** 播放头劈切：t 处命中且两侧均 ≥0.5s 的 clip 一分为二（可只切选中集；locked 轨跳过）。 */
export function splitClipsAt(project: TimelineProject, t: number, onlyIds?: Set<string>): TimelineProject {
  let changed = false;
  const tracks = project.tracks.map((track) => {
    if (track.locked) return track;
    const clips: TrackClip[] = [];
    let trackChanged = false;
    track.clips.forEach((clip, i) => {
      const prevEnd = i > 0 ? clipEnd(track.clips[i - 1]) : 0;
      const nextStart = i < track.clips.length - 1 ? track.clips[i + 1].start : Number.POSITIVE_INFINITY;
      const canSplit =
        (!onlyIds || onlyIds.has(clip.id)) &&
        t >= clip.start + MIN_CLIP_SECONDS - EPS &&
        t <= clipEnd(clip) - MIN_CLIP_SECONDS + EPS &&
        // 劈切点不得落在任一侧的转场重叠窗内（否则切出的残段会越窗重叠）
        t >= prevEnd - EPS &&
        t <= nextStart + EPS;
      if (!canSplit) { clips.push(clip); return; }
      const cut = roundTime(Math.min(Math.max(t, clip.start + MIN_CLIP_SECONDS), clipEnd(clip) - MIN_CLIP_SECONDS));
      const offset = roundTime(cut - clip.start);
      const left: TrackClip = { ...clip, outPoint: roundTime(clip.inPoint + offset), transitionOut: "cut" };
      const right: TrackClip = { ...clip, id: newClipId(), start: cut, inPoint: roundTime(clip.inPoint + offset) };
      clips.push(left, right);
      trackChanged = true;
      changed = true;
    });
    return trackChanged ? { ...track, clips } : track;
  });
  return changed ? { ...project, tracks } : project;
}

/** 字段直改（标题/音量/字幕文本/转场）。转场变更会推拉相邻 clip 到目标重叠。 */
export function updateClip(
  project: TimelineProject,
  clipId: string,
  patch: Partial<Pick<TrackClip, "title" | "transitionOut" | "transitionMs" | "volume" | "text">>,
): TimelineProject {
  const hit = findClip(project, clipId);
  if (!hit || hit.track.locked) return project;
  const { track, clipIndex, clip } = hit;
  const next = track.clips[clipIndex + 1];
  let patched: TrackClip = { ...clip, ...patch };
  if (patched.transitionOut === "dissolve") {
    const maxMs = Math.min(MAX_TRANSITION_MS, clipDuration(patched) * 1000, next ? clipDuration(next) * 1000 : MAX_TRANSITION_MS);
    patched = { ...patched, transitionMs: Math.min(Math.max(Math.round(patched.transitionMs), MIN_TRANSITION_MS), Math.max(MIN_TRANSITION_MS, maxMs)) };
  }
  const transitionChanged = patch.transitionOut !== undefined || patch.transitionMs !== undefined;
  const clips = track.clips.map((item, i) => {
    if (i === clipIndex) return patched;
    // 相邻（贴边或重叠）时把下一 clip 推到目标重叠：cut→贴边，dissolve→压入转场窗
    if (transitionChanged && i === clipIndex + 1 && next && next.start <= clipEnd(patched) + EPS) {
      return { ...item, start: roundTime(clipEnd(patched) - allowedOverlap(patched)) };
    }
    return item;
  });
  return replaceTrackClips(project, track.id, clips);
}

/** 媒体替换（G6 定点重拍）：只换 clip 的媒体指针，时间窗/转场/音量原样保留。 */
export function replaceClipMedia(
  project: TimelineProject,
  clipId: string,
  media: { srcUrl: string; assetId?: string; mediaType?: TrackClip["mediaType"] },
): TimelineProject {
  const hit = findClip(project, clipId);
  if (!hit || hit.track.locked) return project;
  const clips = hit.track.clips.map((item, i) => (i === hit.clipIndex
    ? { ...item, srcUrl: media.srcUrl, assetId: media.assetId ?? item.assetId, mediaType: media.mediaType ?? item.mediaType }
    : item));
  return replaceTrackClips(project, hit.track.id, clips);
}

/** 字幕轨落一条字幕 clip（trackId 指定目标字幕轨，缺省取首条；无字幕轨时自动创建）。 */
export function addCaptionItem(project: TimelineProject, item: { start: number; duration: number; text: string; title?: string }, trackId?: string): TimelineProject {
  const requested = trackId ? trackOf(project, trackId) : undefined;
  const track = (requested?.kind === "caption" ? requested : undefined) ?? firstTrackOfKind(project, "caption") ?? createTrack("caption", "字幕轨 1");
  const withTrack = trackOf(project, track.id) ? project : { ...project, tracks: [...project.tracks, track] };
  const clip: TrackClip = {
    id: newClipId(),
    assetId: "",
    srcUrl: "",
    start: Math.max(0, roundTime(item.start)),
    inPoint: 0,
    outPoint: Math.max(MIN_CLIP_SECONDS, roundTime(item.duration)),
    transitionOut: "cut",
    transitionMs: DEFAULT_DISSOLVE_MS,
    title: item.title ?? item.text.slice(0, 16),
    text: item.text,
  };
  return addClipToTrack(withTrack, track.id, clip);
}

/** BGM 槽位：替换全部 role==="bgm" clip（无音频轨时自动创建，落位 t=0 铺满时间线）。 */
export function setBgmClip(project: TimelineProject, bgm?: { assetId: string; srcUrl: string; title: string; volume: number }): TimelineProject {
  const tracks = project.tracks.map((track) => ({ ...track, clips: track.clips.filter((clip) => clip.role !== "bgm") }));
  const cleaned = { ...project, tracks };
  if (!bgm) return cleaned;
  const track = firstTrackOfKind(cleaned, "audio") ?? createTrack("audio", "音频轨 1");
  const withTrack = trackOf(cleaned, track.id) ? cleaned : { ...cleaned, tracks: [...cleaned.tracks, track] };
  const clip: TrackClip = {
    id: newClipId(),
    assetId: bgm.assetId,
    srcUrl: bgm.srcUrl,
    start: 0,
    inPoint: 0,
    outPoint: Math.max(timelineDuration(withTrack), DEFAULT_CLIP_SECONDS),
    transitionOut: "cut",
    transitionMs: DEFAULT_DISSOLVE_MS,
    title: bgm.title,
    volume: bgm.volume,
    role: "bgm",
  };
  return addClipToTrack(withTrack, track.id, clip);
}

// ---- 撤销/重做（编辑器内历史栈；project 快照不可变引用即可） ----

export type TimelineHistory = { past: TimelineProject[]; future: TimelineProject[] };
export const EMPTY_TIMELINE_HISTORY: TimelineHistory = { past: [], future: [] };
const HISTORY_LIMIT = 60;

export function pushTimelineHistory(history: TimelineHistory, current: TimelineProject): TimelineHistory {
  return { past: [...history.past.slice(-(HISTORY_LIMIT - 1)), current], future: [] };
}

export function undoTimeline(history: TimelineHistory, current: TimelineProject): { project: TimelineProject; history: TimelineHistory } | null {
  const previous = history.past.at(-1);
  if (!previous) return null;
  return { project: previous, history: { past: history.past.slice(0, -1), future: [current, ...history.future] } };
}

export function redoTimeline(history: TimelineHistory, current: TimelineProject): { project: TimelineProject; history: TimelineHistory } | null {
  const next = history.future[0];
  if (!next) return null;
  return { project: next, history: { past: [...history.past, current], future: history.future.slice(1) } };
}

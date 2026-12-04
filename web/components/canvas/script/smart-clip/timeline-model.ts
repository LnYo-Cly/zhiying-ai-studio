import type { FilmAspectRatio } from "@/lib/zhiying/film-compile-api";

/**
 * 浏览器剪辑器纯数据模型 v2（smart-clip 时间线）：多轨自由定位。
 * - tracks[] 承载 video/audio/caption 轨；clips 按 start 单调排序、自由落位。
 * - 同轨重叠只允许出现在前 clip 的 dissolve 转场窗内（overlap ≤ transitionMs/1000），
 *   cut 相邻 clip 只允许贴边；变更函数（timeline-ops.ts）内部收敛到该不变量。
 * - 字幕轨仅模型 + 渲染占位（E2 才接真实转写）。
 */
export const MIN_CLIP_SECONDS = 0.5;
export const MIN_TRANSITION_MS = 100;
export const MAX_TRANSITION_MS = 2000;
export const DEFAULT_DISSOLVE_MS = 500;
/** 图片/资产投递轨道时的默认 clip 时长（静帧素材）。 */
export const DEFAULT_CLIP_SECONDS = 3;

export type TrackKind = "video" | "audio" | "caption";
export const TRACK_KIND_LABELS: Record<TrackKind, string> = { video: "视频轨", audio: "音频轨", caption: "字幕轨" };

export type TrackClip = {
  /** clip_xxx */
  id: string;
  /** 弱引用镜头 id（故事板初始化来源） */
  shotId?: string;
  /** 溯源：来源画布节点（「回画布重新生成」定位用） */
  sourceNodeId?: string;
  assetId: string;
  srcUrl: string;
  /** 时间轴秒（自由定位，轨内排序键） */
  start: number;
  /** 秒，trim 窗口（源素材内） */
  inPoint: number;
  outPoint: number;
  /** 与轨内下一 clip 的转场；dissolve 时允许下一 clip 压入 transitionMs 窗 */
  transitionOut: "cut" | "dissolve";
  transitionMs: number;
  title: string;
  /** 音频增益 0..1（audio 轨；缺省按 1 处理） */
  volume?: number;
  /** 字幕文本（caption 轨） */
  text?: string;
  /** BGM 槽位标记（工具条 BGM 选择的替换对象） */
  role?: "bgm";
  /** 媒体形态：video 轨上允许静帧图片（资产投递）；缺省按轨 kind 推断（video→video、audio→audio）。 */
  mediaType?: "video" | "image" | "audio";
};

export type TimelineTrack = {
  /** trk_xxx */
  id: string;
  kind: TrackKind;
  name: string;
  muted: boolean;
  hidden: boolean;
  locked: boolean;
  clips: TrackClip[];
};

export type TimelineProject = {
  aspectRatio: FilmAspectRatio;
  tracks: TimelineTrack[];
  version: 2;
};

/** 编辑器选中态（UI 共享；多选时 ids 为选中集合）。 */
export type TimelineSelection = { kind: "clip"; ids: string[] } | null;

export const roundTime = (value: number) => Math.round(value * 1000) / 1000;
const EPS = 1e-6;

export function clipDuration(clip: Pick<TrackClip, "inPoint" | "outPoint">): number {
  return roundTime(clip.outPoint - clip.inPoint);
}

export function clipEnd(clip: Pick<TrackClip, "start" | "inPoint" | "outPoint">): number {
  return roundTime(clip.start + clipDuration(clip));
}

/** 相邻 clip 允许的重叠窗（秒）：只有前 clip dissolve 出转场时非零。 */
export function allowedOverlap(prev: Pick<TrackClip, "transitionOut" | "transitionMs">): number {
  return prev.transitionOut === "dissolve" ? prev.transitionMs / 1000 : 0;
}

export function findClip(project: TimelineProject, clipId: string): { track: TimelineTrack; trackIndex: number; clipIndex: number; clip: TrackClip } | null {
  for (let trackIndex = 0; trackIndex < project.tracks.length; trackIndex++) {
    const track = project.tracks[trackIndex];
    const clipIndex = track.clips.findIndex((clip) => clip.id === clipId);
    if (clipIndex >= 0) return { track, trackIndex, clipIndex, clip: track.clips[clipIndex] };
  }
  return null;
}

export function trackOf(project: TimelineProject, trackId: string): TimelineTrack | undefined {
  return project.tracks.find((track) => track.id === trackId);
}

export function firstTrackOfKind(project: TimelineProject, kind: TrackKind): TimelineTrack | undefined {
  return project.tracks.find((track) => track.kind === kind);
}

export function tracksOfKind(project: TimelineProject, kind: TrackKind): TimelineTrack[] {
  return project.tracks.filter((track) => track.kind === kind);
}

/** 总时长 = 所有轨 clip 末端的最大值（自由定位下与轨序无关）。 */
export function timelineDuration(project: Pick<TimelineProject, "tracks">): number {
  let end = 0;
  for (const track of project.tracks) {
    for (const clip of track.clips) end = Math.max(end, clipEnd(clip));
  }
  return roundTime(end);
}

export function trackClipCount(project: TimelineProject): number {
  return project.tracks.reduce((count, track) => count + track.clips.length, 0);
}

/** 计算适配当前视口宽度的全片缩放比例（px/s），留出轨道头与尾部呼吸空间并限制在 [20, 180]。 */
export function computeFitZoom(durationSeconds: number, viewportWidthPx: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 60;
  const usable = Math.max(240, viewportWidthPx - 160);
  return Math.round(Math.max(20, Math.min(180, usable / durationSeconds)));
}

/** t 时刻某轨可见 clip 与透明度：cut 边界单 clip；dissolve 重叠窗内双 clip 交叉（p 与 1−p）。 */
export function visibleAt(clips: TrackClip[], t: number): { index: number; opacity: number }[] {
  const visible: { index: number; opacity: number }[] = [];
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    if (t < clip.start || t >= clipEnd(clip)) continue;
    let opacity = 1;
    const prev = clips[i - 1];
    if (prev && prev.transitionOut === "dissolve" && prev.transitionMs > 0) {
      const overlap = clipEnd(prev) - clip.start;
      if (overlap > EPS && t < clip.start + overlap) opacity = roundTime((t - clip.start) / overlap);
    }
    visible.push({ index: i, opacity });
  }
  for (const entering of visible) {
    if (entering.opacity >= 1) continue;
    const exiting = visible.find((item) => item.index === entering.index - 1);
    if (exiting) exiting.opacity = roundTime(1 - entering.opacity);
  }
  return visible;
}

/**
 * t 时刻画面合成栈：按轨序自下而上，每轨取 visibleAt 的 clip + 透明度
 * （hidden 轨不参与；预览与导出共用同一份叠画顺序）。
 */
export function videoStackAt(project: TimelineProject, t: number): { track: TimelineTrack; clip: TrackClip; opacity: number }[] {
  const stack: { track: TimelineTrack; clip: TrackClip; opacity: number }[] = [];
  for (const track of project.tracks) {
    if (track.kind !== "video" || track.hidden) continue;
    for (const item of visibleAt(track.clips, t)) {
      if (item.opacity > 0.001) stack.push({ track, clip: track.clips[item.index], opacity: item.opacity });
    }
  }
  return stack;
}

/** t 时刻发声的音频 clip（未静音 audio 轨内 start≤t<end）。 */
export function audioClipsAt(project: TimelineProject, t: number): { track: TimelineTrack; clip: TrackClip }[] {
  const out: { track: TimelineTrack; clip: TrackClip }[] = [];
  for (const track of project.tracks) {
    if (track.kind !== "audio" || track.muted) continue;
    for (const clip of track.clips) {
      if (t >= clip.start && t < clipEnd(clip)) out.push({ track, clip });
    }
  }
  return out;
}

/** t 时刻命中的字幕 clip（caption 轨渲染占位用）。 */
export function captionAt(project: TimelineProject, t: number): TrackClip | null {
  for (const track of project.tracks) {
    if (track.kind !== "caption" || track.hidden) continue;
    const clip = track.clips.find((item) => t >= item.start && t < clipEnd(item));
    if (clip) return clip;
  }
  return null;
}

/** 不变量体检（测试与调试用；ops 内部收敛，正常路径恒空）。 */
export function timelineIssues(project: TimelineProject): string[] {
  const issues: string[] = [];
  const seen = new Set<string>();
  for (const track of project.tracks) {
    track.clips.forEach((clip, i) => {
      if (!clip.id) issues.push(`${track.id} clip[${i}] 缺 id`);
      if (seen.has(clip.id)) issues.push(`clip id 重复：${clip.id}`);
      seen.add(clip.id);
      if (clip.start < -EPS) issues.push(`${clip.id} start 为负`);
      if (clip.inPoint < -EPS) issues.push(`${clip.id} inPoint 为负`);
      if (!(clip.outPoint - clip.inPoint >= MIN_CLIP_SECONDS - EPS)) issues.push(`${clip.id} 时长不足 ${MIN_CLIP_SECONDS}s`);
      if (clip.transitionOut === "dissolve" && !(clip.transitionMs >= MIN_TRANSITION_MS - 1 && clip.transitionMs <= MAX_TRANSITION_MS + 1)) {
        issues.push(`${clip.id} 转场时长越界：${clip.transitionMs}ms`);
      }
      if (clip.transitionOut === "dissolve" && clip.transitionMs / 1000 > clipDuration(clip) + EPS) {
        issues.push(`${clip.id} dissolve 压过自身时长`);
      }
      const prev = track.clips[i - 1];
      if (!prev) return;
      if (clip.start < prev.start - EPS) issues.push(`${clip.id} start 回退`);
      const overlap = clipEnd(prev) - clip.start;
      if (overlap > allowedOverlap(prev) + EPS) {
        issues.push(`${clip.id} 同轨重叠越过 ${prev.id} 转场窗`);
      }
      // 非相邻空间重叠：dissolve 窗只允许吃进紧邻的下一个 clip
      for (let j = 0; j < i - 1; j++) {
        if (clipEnd(track.clips[j]) > clip.start + EPS) {
          issues.push(`${clip.id} 与非相邻 clip ${track.clips[j].id} 重叠`);
          break;
        }
      }
    });
  }
  return issues;
}

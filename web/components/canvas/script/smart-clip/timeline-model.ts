import type { FilmAspectRatio } from "@/lib/zhiying/film-compile-api";
import type { FilmShotRow } from "../film-tab";

/**
 * 浏览器剪辑器纯数据模型（smart-clip 时间线）：单视频轨磁性布局 + 可选 BGM。
 * 起始时间由前序片段推导（dissolve 与下一镜重叠 transitionMs，总时长相应扣减），
 * 所有变更函数纯返回新 project；trim/update 内部收敛到不变量（见 timelineIssues）。
 */

export const MIN_CLIP_SECONDS = 0.5;
export const MIN_TRANSITION_MS = 100;
export const MAX_TRANSITION_MS = 2000;
export const DEFAULT_DISSOLVE_MS = 500;

export type TimelineClip = {
  /** clip_xxx */
  id: string;
  /** 弱引用镜头 id（导入裸素材时缺省） */
  shotId?: string;
  assetId: string;
  srcUrl: string;
  /** 秒，trim 窗口（源素材内） */
  inPoint: number;
  outPoint: number;
  /** 与下一镜的转场 */
  transitionOut: "cut" | "dissolve";
  /** dissolve 时长（cut 时无效果，保留值便于切回） */
  transitionMs: number;
  title: string;
};

/** BGM/配音（单条，全片循环或单次）。 */
export type AudioClip = {
  id: string;
  assetId: string;
  srcUrl: string;
  volume: number;
  loop: boolean;
  offsetMs: number;
};

export type TimelineProject = {
  aspectRatio: FilmAspectRatio;
  /** 单视频轨（线性磁序） */
  clips: TimelineClip[];
  bgm?: AudioClip;
  version: 1;
};

/** 编辑器选中态（UI 共享；放模型侧避免 shell↔canvas/inspector 循环依赖）。 */
export type TimelineSelection = { kind: "clip"; id: string } | { kind: "bgm" } | null;

const round3 = (value: number) => Math.round(value * 1000) / 1000;

export function clipDuration(clip: Pick<TimelineClip, "inPoint" | "outPoint">): number {
  return round3(clip.outPoint - clip.inPoint);
}

/** 每个 clip 的起始时间：dissolve 尾部与下一镜重叠 transitionMs/1000 秒。 */
export function clipStarts(clips: TimelineClip[]): number[] {
  const starts: number[] = [];
  let cursor = 0;
  for (const clip of clips) {
    starts.push(round3(cursor));
    cursor += clipDuration(clip);
    if (clip.transitionOut === "dissolve") cursor -= clip.transitionMs / 1000;
  }
  return starts;
}

/** 总时长 = Σ(out−in) − Σ(dissolve 重叠) = 末镜起始 + 末镜时长。 */
export function timelineDuration(project: Pick<TimelineProject, "clips">): number {
  const clips = project.clips;
  if (clips.length === 0) return 0;
  const starts = clipStarts(clips);
  return round3(starts[clips.length - 1] + clipDuration(clips[clips.length - 1]));
}

/** 成片镜序行 → 时间线（只收就绪且有 assetId 的镜；match-cut 归 cut）。 */
export function createTimelineFromRows(
  rows: FilmShotRow[],
  aspectRatio: FilmAspectRatio,
): TimelineProject {
  return {
    aspectRatio,
    version: 1,
    clips: rows
      .filter((row) => row.ready && row.videoUrl && row.assetId)
      .map((row) => ({
        id: `clip_${row.number}`,
        shotId: undefined,
        assetId: row.assetId as string,
        srcUrl: row.videoUrl as string,
        inPoint: 0,
        outPoint: Math.max(MIN_CLIP_SECONDS, round3(row.durationSeconds) || MIN_CLIP_SECONDS),
        transitionOut: row.transition === "dissolve" ? "dissolve" : "cut",
        transitionMs: DEFAULT_DISSOLVE_MS,
        title: row.title,
      })),
  };
}

/** reorder 后 dissolve 可能压过相邻片段时长 → 收敛到两侧时长内，保证起始时间单调不减。 */
function normalizeTransitions(clips: TimelineClip[]): TimelineClip[] {
  return clips.map((clip, i) => {
    if (clip.transitionOut !== "dissolve" || i === clips.length - 1) return clip;
    const next = clips[i + 1];
    const maxMs = Math.min(MAX_TRANSITION_MS, clipDuration(clip) * 1000, clipDuration(next) * 1000);
    const ms = Math.round(Math.min(Math.max(clip.transitionMs, MIN_TRANSITION_MS), maxMs));
    return ms === clip.transitionMs ? clip : { ...clip, transitionMs: ms };
  });
}

/** 单轨重排（磁性时间线没有自由平移，move 即 reorder）。 */
export function reorderClip(project: TimelineProject, fromIndex: number, toIndex: number): TimelineProject {
  const clips = project.clips;
  const to = Math.max(0, Math.min(clips.length - 1, Math.round(toIndex)));
  if (fromIndex < 0 || fromIndex >= clips.length || fromIndex === to) return project;
  const next = [...clips];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(to, 0, moved);
  return { ...project, clips: normalizeTransitions(next) };
}

/**
 * trim 窗口直改（钳制而非拒绝）：in ≥ 0、out ≤ maxSourceSeconds（未知则不限）、
 * out−in ≥ 0.5s；只动 in 时 out 锚定（in 最多顶到 out−0.5），越界请求收敛到最近合法值。
 */
export function trimClip(
  project: TimelineProject,
  clipId: string,
  patch: { inPoint?: number; outPoint?: number },
  maxSourceSeconds?: number,
): TimelineProject {
  const index = project.clips.findIndex((clip) => clip.id === clipId);
  if (index < 0) return project;
  const clip = project.clips[index];
  const capOut = Math.max(maxSourceSeconds ?? Number.POSITIVE_INFINITY, MIN_CLIP_SECONDS);
  const wantIn = patch.inPoint ?? clip.inPoint;
  let inPoint = round3(Math.min(Math.max(wantIn, 0), Math.max(0, capOut - MIN_CLIP_SECONDS)));
  // in-only 编辑 out 锚定：in 最多顶到 out−0.5
  const outPoint = patch.outPoint === undefined
    ? clip.outPoint
    : round3(Math.min(Math.max(patch.outPoint, inPoint + MIN_CLIP_SECONDS), capOut));
  if (patch.outPoint === undefined) inPoint = Math.min(inPoint, round3(clip.outPoint - MIN_CLIP_SECONDS));
  const next = project.clips.map((c, i) => (i === index ? { ...c, inPoint, outPoint } : c));
  return { ...project, clips: normalizeTransitions(next) };
}

/** 标题/转场直改（转场时长钳到 [100,2000]ms 且不压过相邻片段时长）。 */
export function updateClip(
  project: TimelineProject,
  clipId: string,
  patch: { title?: string; transitionOut?: "cut" | "dissolve"; transitionMs?: number },
): TimelineProject {
  const index = project.clips.findIndex((clip) => clip.id === clipId);
  if (index < 0) return project;
  const clips = project.clips.map((clip, i) => (i === index ? { ...clip, ...patch } : clip));
  return { ...project, clips: normalizeTransitions(clips) };
}

export function removeClip(project: TimelineProject, clipId: string): TimelineProject {
  const clips = project.clips.filter((clip) => clip.id !== clipId);
  return clips.length === project.clips.length ? project : { ...project, clips: normalizeTransitions(clips) };
}

export function setBgm(project: TimelineProject, bgm: AudioClip | undefined): TimelineProject {
  return { ...project, bgm };
}

/** t 时刻可见片段与不透明度：cut 边界单镜；dissolve 重叠窗内双镜交叉（p 与 1−p）。 */
export function visibleAt(clips: TimelineClip[], t: number): { index: number; opacity: number }[] {
  if (clips.length === 0) return [];
  const starts = clipStarts(clips);
  const total = starts[clips.length - 1] + clipDuration(clips[clips.length - 1]);
  const time = Math.min(Math.max(t, 0), Math.max(0, total - 0.001));
  const visible: { index: number; opacity: number }[] = [];
  for (let i = 0; i < clips.length; i++) {
    const start = starts[i];
    if (time < start || time >= start + clipDuration(clips[i])) continue;
    let opacity = 1;
    const prev = clips[i - 1];
    if (i > 0 && prev.transitionOut === "dissolve" && prev.transitionMs > 0) {
      const span = prev.transitionMs / 1000;
      if (time < start + span) opacity = round3((time - start) / span);
    }
    visible.push({ index: i, opacity });
  }
  for (const entering of visible) {
    if (entering.opacity >= 1) continue;
    const exiting = visible.find((item) => item.index === entering.index - 1);
    if (exiting) exiting.opacity = 1 - entering.opacity;
  }
  return visible;
}

/** 不变量体检（测试与调试用；变更函数已内部收敛，正常路径恒空）。 */
export function timelineIssues(project: TimelineProject): string[] {
  const issues: string[] = [];
  const seen = new Set<string>();
  project.clips.forEach((clip, i) => {
    if (!clip.id) issues.push(`clip[${i}] 缺 id`);
    if (seen.has(clip.id)) issues.push(`clip[${i}] id 重复：${clip.id}`);
    seen.add(clip.id);
    if (!(clip.outPoint - clip.inPoint >= MIN_CLIP_SECONDS - 1e-6)) {
      issues.push(`${clip.id} 时长不足 ${MIN_CLIP_SECONDS}s`);
    }
    if (clip.transitionOut === "dissolve") {
      if (!(clip.transitionMs >= MIN_TRANSITION_MS - 1 && clip.transitionMs <= MAX_TRANSITION_MS + 1)) {
        issues.push(`${clip.id} 转场时长越界：${clip.transitionMs}ms`);
      }
      const next = project.clips[i + 1];
      if (next && clip.transitionMs / 1000 > Math.min(clipDuration(clip), clipDuration(next)) + 1e-6) {
        issues.push(`${clip.id} dissolve 压过相邻片段时长`);
      }
    }
  });
  const starts = clipStarts(project.clips);
  if (starts.some((start, i) => i > 0 && start < starts[i - 1] - 1e-6)) issues.push("起始时间出现回退");
  return issues;
}

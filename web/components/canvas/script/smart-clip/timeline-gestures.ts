import { clipEnd, type TimelineTrack, type TrackClip, type TrackKind } from "./timeline-model";

/**
 * 时间线手势的纯几何部分：吸附候选收集/命中、跨轨落点判定。
 * DOM 直写与 pointer 生命周期归 timeline-canvas.tsx；这里只留可单测的纯函数。
 */

/** 边缘吸附阈值（像素）：拖动的 clip 边/播放头/零点距离 ≤8px 时吸附并出参考线。 */
export const SNAP_PX = 8;
/** 拖拽激活阈值（px）：以内视为点击选中。 */
export const DRAG_THRESHOLD_PX = 8;

export type LaneRect = { trackId: string; kind: TrackKind; locked: boolean; top: number; bottom: number };

/** 吸附候选时间集合：目标轨其他 clip 的 start/end + 播放头 + 零点。 */
export function snapTargets(track: TimelineTrack, excludeIds: ReadonlySet<string>, playheadT: number): number[] {
  const targets = [0, playheadT];
  for (const clip of track.clips) {
    if (excludeIds.has(clip.id)) continue;
    targets.push(clip.start, clipEnd(clip));
  }
  return targets;
}

/** want 时间与最近候选差 ≤ SNAP_PX（折算秒）→ 吸附到该候选，否则原样放行。 */
export function snapTime(want: number, targets: number[], pxPerSec: number): { t: number; guideT: number | null } {
  let best = Number.POSITIVE_INFINITY;
  let hit: number | null = null;
  for (const candidate of targets) {
    const distance = Math.abs(candidate - want);
    if (distance < best) { best = distance; hit = candidate; }
  }
  if (hit !== null && best * pxPerSec <= SNAP_PX) return { t: hit, guideT: hit };
  return { t: want, guideT: null };
}

/** 指针 y → 目标轨：只有同 kind 且未锁定的轨才算合法跨轨落点（越界回落 null）。 */
export function laneAtY(clientY: number, lanes: LaneRect[], kind: TrackKind): LaneRect | null {
  for (const lane of lanes) {
    if (clientY >= lane.top && clientY <= lane.bottom && lane.kind === kind && !lane.locked) return lane;
  }
  return null;
}

/** clip 展示时长标签（拖拽直写与渲染共用）。 */
export function clipDurationLabel(clip: TrackClip, liveDelta = 0): string {
  return `${Math.max(0.5, clip.outPoint - clip.inPoint + liveDelta).toFixed(1)}s`;
}

import { nanoid } from "nanoid";

import type { DirectorKeyframe, DirectorTransform, DirectorVec3 } from "./types";

/** 画线采样的最小点距（米），更密的样本对结果无贡献。 */
export const DIRECTOR_PATH_SAMPLE_MIN_DIST = 0.05;
/** 一条画出来轨道允许的关键帧上限：再多只剩噪音。 */
export const DIRECTOR_PATH_MAX_KEYS = 24;

export type DirectorPathDrawMode = "drag" | "click";

/**
 * 采样点入队判据：与上一点在地面（XZ）距离达到阈值才收。
 * 返回 true 表示应采纳该点。
 */
export function directorPathAcceptPoint(points: DirectorVec3[], next: DirectorVec3): boolean {
    if (!points.length) return true;
    const last = points[points.length - 1];
    return Math.hypot(next[0] - last[0], next[2] - last[2]) >= DIRECTOR_PATH_SAMPLE_MIN_DIST;
}

/** 等弧长重采样：把任意密度的折线匀成固定段数，返回每段端点（含首尾）。 */
export function directorPathResample(points: DirectorVec3[], count: number): DirectorVec3[] {
    if (points.length < 2 || count < 2) return points.slice(0, 2);
    const segments = points.slice(1).map((point, index) => {
        const previous = points[index];
        return Math.hypot(point[0] - previous[0], point[1] - previous[1], point[2] - previous[2]);
    });
    const total = segments.reduce((sum, length) => sum + length, 0);
    if (total <= 0) return [points[0], points[points.length - 1]];
    const out: DirectorVec3[] = [points[0]];
    let segmentIndex = 0;
    let segmentStart = points[0];
    let covered = 0;
    for (let step = 1; step < count - 1; step += 1) {
        const goal = (total * step) / (count - 1);
        while (segmentIndex < segments.length - 1 && covered + segments[segmentIndex] < goal) {
            covered += segments[segmentIndex];
            segmentIndex += 1;
            segmentStart = points[segmentIndex];
        }
        const segLength = segments[segmentIndex];
        const t = segLength > 0 ? (goal - covered) / segLength : 0;
        const segEnd = points[segmentIndex + 1];
        out.push(segmentStart.map((value, axis) => value + (segEnd[axis] - value) * t) as DirectorVec3);
    }
    out.push(points[points.length - 1]);
    return out;
}

/**
 * 画出来的地面点 → 对象 transform 关键帧。
 * 时间按弧长均摊到 [0, duration]；关键帧数量按时长自适应并封顶。
 * y 轴用对象自身高度（不贴到 0），rotation/scale 继承 base。
 */
export function directorPathToKeyframes(points: DirectorVec3[], duration: number, base: DirectorTransform): DirectorKeyframe[] {
    if (points.length < 2 || !(duration > 0)) return [];
    const count = Math.min(DIRECTOR_PATH_MAX_KEYS, Math.max(2, Math.ceil(duration * 2)));
    const sampled = directorPathResample(points, count);
    return sampled.map((point, index) => ({
        id: nanoid(),
        time: (duration * index) / (count - 1),
        transform: { position: [point[0], base.position[1], point[2]], rotation: base.rotation, scale: base.scale },
    }));
}

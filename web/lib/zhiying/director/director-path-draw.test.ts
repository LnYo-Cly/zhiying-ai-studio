import { describe, expect, it } from "vitest";

import { DIRECTOR_PATH_SAMPLE_MIN_DIST, directorPathAcceptPoint, directorPathResample, directorPathToKeyframes } from "./director-path-draw";
import { directorIdentityTransform } from "./director-scene";
import type { DirectorVec3 } from "./types";

describe("directorPathAcceptPoint：地面 XZ 距离阈值采样", () => {
    it("首点必收；同点与低于阈值的抖动丢弃", () => {
        const points: DirectorVec3[] = [];
        expect(directorPathAcceptPoint(points, [0, 0, 0])).toBe(true);
        points.push([0, 0, 0]);
        expect(directorPathAcceptPoint(points, [0.01, 0, 0.01])).toBe(false);
        expect(directorPathAcceptPoint(points, [DIRECTOR_PATH_SAMPLE_MIN_DIST, 0, 0])).toBe(true);
    });

    it("y 不参与距离：悬空抖动不污染地面采样", () => {
        expect(directorPathAcceptPoint([[0, 0, 0]], [0, 5, 0])).toBe(false);
    });
});

describe("directorPathResample：等弧长重采样", () => {
    it("折线匀成固定段数且首尾不动", () => {
        const resampled = directorPathResample([[0, 0, 0], [1, 0, 0], [1, 0, 1]], 5);
        expect(resampled).toHaveLength(5);
        expect(resampled[0]).toEqual([0, 0, 0]);
        expect(resampled[4]).toEqual([1, 0, 1]);
        // 拐角在弧长 1/2 处，第 3 个采样点应落在拐角附近。
        expect(resampled[2]).toEqual([1, 0, 0]);
    });

    it("单点/退化成线的路径安全返回", () => {
        expect(directorPathResample([[1, 0, 1]], 6)).toHaveLength(1);
        expect(directorPathResample([[0, 0, 0], [0, 0, 0]], 4)).toEqual([[0, 0, 0], [0, 0, 0]]);
    });
});

describe("directorPathToKeyframes：画线 → transform 关键帧", () => {
    const base = { ...directorIdentityTransform([9, 1.7, 9]), rotation: [0, 0.5, 0] as DirectorVec3, scale: [2, 2, 2] as DirectorVec3 };

    it("时间均摊到 [0, duration]，y/rotation/scale 继承 base，XZ 取路径", () => {
        const keys = directorPathToKeyframes([[0, 0, 0], [4, 0, 0]], 4, base);
        expect(keys.length).toBeGreaterThanOrEqual(2);
        expect(keys[0].time).toBe(0);
        expect(keys[keys.length - 1].time).toBe(4);
        expect(keys[0].transform.position).toEqual([0, 1.7, 0]);
        expect(keys[keys.length - 1].transform.position).toEqual([4, 1.7, 0]);
        expect(keys[0].transform.rotation).toEqual(base.rotation);
        expect(keys[0].transform.scale).toEqual([2, 2, 2]);
        // 时间单调递增。
        for (let index = 1; index < keys.length; index += 1) expect(keys[index].time).toBeGreaterThan(keys[index - 1].time);
    });

    it("点数 <2 或 duration<=0 返回空（不产生坏关键帧）", () => {
        expect(directorPathToKeyframes([[0, 0, 0]], 4, base)).toEqual([]);
        expect(directorPathToKeyframes([[0, 0, 0], [1, 0, 0]], 0, base)).toEqual([]);
    });
});

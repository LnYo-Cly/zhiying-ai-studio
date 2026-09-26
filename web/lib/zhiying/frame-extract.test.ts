import { describe, expect, test } from "vitest";
import { FRAME_STRIP_MAX, frameStripTimestamps } from "./frame-extract";

describe("frameStripTimestamps（逐帧拉片时间戳）", () => {
  test("endpoints 取首尾两帧；极短视频退化为单帧", () => {
    expect(frameStripTimestamps(8, "endpoints")).toEqual([0, 7.95]);
    expect(frameStripTimestamps(0.05, "endpoints")).toEqual([0]);
    expect(frameStripTimestamps(0, "endpoints")).toEqual([0]);
  });

  test("间隔抽帧从 0 起、恒含尾帧、上限截断", () => {
    expect(frameStripTimestamps(10, 5)).toEqual([0, 5, 9.95]);
    expect(frameStripTimestamps(10, 2)).toEqual([0, 2, 4, 6, 8, 9.95]);
    // 1 秒间隔 × 60s 素材 → 顶到上限，末帧替换为真实尾帧。
    const stamps = frameStripTimestamps(60, 1);
    expect(stamps.length).toBe(FRAME_STRIP_MAX);
    expect(stamps[0]).toBe(0);
    expect(stamps[FRAME_STRIP_MAX - 1]).toBeCloseTo(59.95);
  });

  test("非法间隔回落最小间隔 0.1s", () => {
    const stamps = frameStripTimestamps(0.5, -3);
    expect(stamps[0]).toBe(0);
    expect(stamps.length).toBeGreaterThan(1);
  });
});

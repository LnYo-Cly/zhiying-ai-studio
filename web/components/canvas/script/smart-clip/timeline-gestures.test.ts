import assert from "node:assert/strict";
import { describe, test } from "vitest";

import { DRAG_THRESHOLD_PX, SNAP_PX, laneAtY, snapTargets, snapTime, type LaneRect } from "./timeline-gestures";
import { createTrack } from "./timeline-ops";
import type { TrackClip } from "./timeline-model";

const clip = (id: string, start: number, duration: number): TrackClip => ({
  id, assetId: `a_${id}`, srcUrl: `u_${id}`, start, inPoint: 0, outPoint: duration,
  transitionOut: "cut", transitionMs: 500, title: id,
});

describe("snapTargets / snapTime（≤8px 边缘吸附）", () => {
  test("候选集 = 零点 + 播放头 + 其他 clip 的 start/end（排除拖动集合自身）", () => {
    const track = { ...createTrack("video"), clips: [clip("a", 0, 5), clip("b", 5, 5), clip("c", 10, 5)] };
    assert.deepEqual(snapTargets(track, new Set(["b"]), 3.2), [0, 3.2, 0, 5, 10, 15]);
    assert.deepEqual(snapTargets(track, new Set(), 0), [0, 0, 0, 5, 5, 10, 10, 15]);
  });

  test("8px 内吸到最近候选并出参考线；超出阈值原样放行", () => {
    const px = 60; // 8px ≈ 0.133s
    const near = snapTime(5.1, [0, 5, 10], px);
    assert.equal(near.t, 5);
    assert.equal(near.guideT, 5);
    const far = snapTime(5.2, [0, 5, 10], px); // 0.2s = 12px 越阈
    assert.equal(far.t, 5.2);
    assert.equal(far.guideT, null);
    // 阈值边界恰 8px 仍吸（0.133s × 60 = 7.98px ≤ 8）
    assert.equal(snapTime(5.13, [0, 5, 10], px).t, 5);
    // 取最近候选而非首个命中
    assert.equal(snapTime(7.6, [0, 5, 10], px).t, 7.6);
    assert.equal(snapTime(9.95, [0, 5, 10], 120).t, 10); // 0.05s×120=6px
    assert.equal(snapTime(9.95, [0, 5, 10], 200).guideT, null); // 同距 10px 越阈
  });

  test("空候选集（实际不会发生：常量零点/播放头总在）仍按原样放行", () => {
    assert.deepEqual(snapTime(3, [], 60), { t: 3, guideT: null });
  });
});

describe("laneAtY（跨轨落点）", () => {
  const lanes: LaneRect[] = [
    { trackId: "v1", kind: "video", locked: false, top: 0, bottom: 96 },
    { trackId: "v2", kind: "video", locked: true, top: 96, bottom: 192 },
    { trackId: "a1", kind: "audio", locked: false, top: 192, bottom: 244 },
  ];

  test("只命中同 kind 未锁定 lane；锁定/异 kind 视为不可落", () => {
    assert.equal(laneAtY(50, lanes, "video")?.trackId, "v1");
    assert.equal(laneAtY(150, lanes, "video"), null); // v2 锁定
    assert.equal(laneAtY(220, lanes, "video"), null); // audio 轨不接 video clip
    assert.equal(laneAtY(220, lanes, "audio")?.trackId, "a1");
    assert.equal(laneAtY(300, lanes, "video"), null); // 越界
  });
});

test("DRAG_THRESHOLD_PX 与 SNAP_PX 量级一致（8px）", () => {
  assert.equal(SNAP_PX, 8);
  assert.equal(DRAG_THRESHOLD_PX, 8);
});

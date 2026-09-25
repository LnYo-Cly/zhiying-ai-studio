import { describe, expect, test } from "vitest";
import {
  clipDuration,
  timelineIssues,
  type TimelineProject,
  type TimelineTrack,
  type TrackClip,
} from "./timeline-model";
import { removeSegmentFromTimeline, segmentStartOnTimeline } from "./transcript-segment-ops";

let seq = 0;
function makeClip(partial: Partial<TrackClip> & { assetId: string }): TrackClip {
  seq += 1;
  return {
    id: `clip_${seq}`,
    srcUrl: "blob:x",
    start: 0,
    inPoint: 0,
    outPoint: 10,
    transitionOut: "cut",
    transitionMs: 500,
    title: partial.assetId,
    ...partial,
  };
}

function makeTrack(clips: TrackClip[], partial?: Partial<TimelineTrack>): TimelineTrack {
  seq += 1;
  return { id: `trk_${seq}`, kind: "video", name: "视频轨", muted: false, hidden: false, locked: false, clips, ...partial };
}

function project(...tracks: TimelineTrack[]): TimelineProject {
  return { aspectRatio: "16:9", tracks, version: 2 };
}

/** 同 assetId 单 clip + 一条他资产 clip 尾随（验证磁吸）。 */
function baseProject() {
  const a = makeClip({ assetId: "a1", start: 0, inPoint: 0, outPoint: 10 });
  const b = makeClip({ assetId: "a2", start: 10, inPoint: 0, outPoint: 6 });
  return { project: project(makeTrack([a, b])), a, b };
}

function trackClips(p: TimelineProject, trackIndex = 0): TrackClip[] {
  return p.tracks[trackIndex].clips;
}

describe("removeSegmentFromTimeline", () => {
  test("中段删除：劈两端 + 右段头删 + 后续 clip 磁吸左移", () => {
    const { project: p, b } = baseProject();
    const next = removeSegmentFromTimeline(p, "a1", { start: 3, end: 5 });
    const clips = trackClips(next);
    expect(timelineIssues(next)).toEqual([]);
    expect(clips).toHaveLength(3);
    // 左残段 [0,3]、右残段源窗 [5,10] 落在 t=3
    expect(clips[0]).toMatchObject({ id: expect.any(String), inPoint: 0, outPoint: 3, start: 0 });
    expect(clips[1]).toMatchObject({ inPoint: 5, outPoint: 10, start: 3 });
    expect(clips[2].id).toBe(b.id);
    expect(clips[2].start).toBe(8); // 10 - 2s 删除窗
  });

  test("头删：clip 左缘推进，时间轴起点磁吸回原位", () => {
    const { project: p, b } = baseProject();
    const next = removeSegmentFromTimeline(p, "a1", { start: 0, end: 2 });
    const clips = trackClips(next);
    expect(timelineIssues(next)).toEqual([]);
    expect(clips[0]).toMatchObject({ inPoint: 2, outPoint: 10, start: 0 });
    expect(clips[1].start).toBe(8);
    expect(clips[1].id).toBe(b.id);
  });

  test("尾删：outPoint 收回，后续 clip 左移闭合", () => {
    const { project: p, b } = baseProject();
    const next = removeSegmentFromTimeline(p, "a1", { start: 7, end: 10 });
    const clips = trackClips(next);
    expect(timelineIssues(next)).toEqual([]);
    expect(clips[0]).toMatchObject({ inPoint: 0, outPoint: 7, start: 0 });
    expect(clips[1].id).toBe(b.id);
    expect(clips[1].start).toBe(7);
  });

  test("整段命中：clip 移除，后续 clip 左移 clip 全程", () => {
    const { project: p, b } = baseProject();
    const next = removeSegmentFromTimeline(p, "a1", { start: -1, end: 11 });
    const clips = trackClips(next);
    expect(timelineIssues(next)).toEqual([]);
    expect(clips).toHaveLength(1);
    expect(clips[0].id).toBe(b.id);
    expect(clips[0].start).toBe(0);
  });

  test("不命中：assetId 不匹配或区间不相交时返回原引用", () => {
    const { project: p } = baseProject();
    expect(removeSegmentFromTimeline(p, "nope", { start: 1, end: 2 })).toBe(p);
    expect(removeSegmentFromTimeline(p, "a1", { start: 20, end: 30 })).toBe(p);
    expect(removeSegmentFromTimeline(p, "a1", { start: 5, end: 5 })).toBe(p);
  });

  test("同一资产多 clip 各自按源窗删除", () => {
    const a = makeClip({ assetId: "a1", start: 0, inPoint: 0, outPoint: 10 });
    const b = makeClip({ assetId: "a1", start: 10, inPoint: 4, outPoint: 8 });
    const p = project(makeTrack([a, b]));
    const next = removeSegmentFromTimeline(p, "a1", { start: 5, end: 6 });
    const clips = trackClips(next);
    expect(timelineIssues(next)).toEqual([]);
    // a：中段删 [5,6] → [0,5]+[5,9](源[6,10])；b：源窗 [4,8] 中段删 → [4,5]+[6,8]
    expect(clips).toHaveLength(4);
    expect(clips.map((c) => clipDuration(c))).toEqual([5, 4, 1, 2]);
    expect(clips.map((c) => c.start)).toEqual([0, 5, 9, 10]);
    expect(clips[3].start + clipDuration(clips[3])).toBe(12);
  });

  test("locked 轨跳过", () => {
    const a = makeClip({ assetId: "a1", start: 0 });
    const p = project(makeTrack([a], { locked: true }));
    expect(removeSegmentFromTimeline(p, "a1", { start: 1, end: 2 })).toBe(p);
  });

  test("image/caption 形态 clip 不处理", () => {
    const img = makeClip({ assetId: "a1", start: 0, mediaType: "image" });
    const cap = makeClip({ assetId: "a1", start: 0, inPoint: 0, outPoint: 4 });
    const p = project(makeTrack([img]), makeTrack([cap], { kind: "caption", name: "字幕轨" }));
    expect(removeSegmentFromTimeline(p, "a1", { start: 1, end: 2 })).toBe(p);
  });

  test("音频轨同资产 clip 一并删除（音画同删）", () => {
    const v = makeClip({ assetId: "a1", start: 0 });
    const audio = makeClip({ assetId: "a1", start: 0 });
    const p = project(makeTrack([v]), makeTrack([audio], { kind: "audio", name: "音频轨" }));
    const next = removeSegmentFromTimeline(p, "a1", { start: 2, end: 8 });
    expect(trackClips(next, 0).map((c) => clipDuration(c))).toEqual([2, 2]);
    expect(trackClips(next, 1).map((c) => clipDuration(c))).toEqual([2, 2]);
    expect(timelineIssues(next)).toEqual([]);
  });

  test("残端不足 0.5s 并入删除窗（尾端碎条）", () => {
    const a = makeClip({ assetId: "a1", start: 0, inPoint: 0, outPoint: 10 });
    const p = project(makeTrack([a]));
    const next = removeSegmentFromTimeline(p, "a1", { start: 3, end: 9.8 });
    const clips = trackClips(next);
    expect(clips).toHaveLength(1);
    expect(clips[0]).toMatchObject({ inPoint: 0, outPoint: 3 });
  });

  test("劈切点落入转场重叠窗时跳过该 clip（不硬切）", () => {
    const a = makeClip({ assetId: "a1", start: 0, inPoint: 0, outPoint: 10, transitionOut: "dissolve", transitionMs: 2000 });
    const b = makeClip({ assetId: "a2", start: 8, inPoint: 0, outPoint: 6 });
    const p = project(makeTrack([a, b]));
    // a 源窗 [9,9.5] 的删除点在 b 的转场重叠窗 [8,10] 内 → splitClipsAt 拒绝
    const next = removeSegmentFromTimeline(p, "a1", { start: 9, end: 9.5 });
    expect(next).toBe(p);
  });
});

describe("segmentStartOnTimeline", () => {
  test("源媒体秒 → clip 时间轴秒（含 trim 偏移）", () => {
    const a = makeClip({ assetId: "a1", start: 4, inPoint: 10, outPoint: 20 });
    const p = project(makeTrack([a]));
    expect(segmentStartOnTimeline(p, "a1", 12.5)).toBe(6.5);
    expect(segmentStartOnTimeline(p, "a1", 10)).toBe(4);
  });

  test("无命中返回 null", () => {
    const a = makeClip({ assetId: "a1", start: 4, inPoint: 10, outPoint: 20 });
    const p = project(makeTrack([a]));
    expect(segmentStartOnTimeline(p, "a1", 5)).toBeNull();
    expect(segmentStartOnTimeline(p, "other", 12)).toBeNull();
  });
});

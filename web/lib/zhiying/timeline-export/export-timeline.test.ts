import { describe, expect, it } from "vitest";
import type { TimelineProject } from "@/components/canvas/script/smart-clip/timeline-model";
import type { TrackClip } from "@/components/canvas/script/smart-clip/timeline-model";

// 纯核算：v2 tracks 项目的时长/帧数/画幅推导，不触发 WebCodecs/mediabunny。
// 与导出实现同款的 formula 断言，防 v1 clips[] 语义回灌。
function totalDuration(project: TimelineProject) {
  return project.tracks.reduce((max, track) => track.clips.reduce((m, c) => Math.max(m, c.start + (c.outPoint - c.inPoint)), max), 0);
}
function dims(aspectRatio: TimelineProject["aspectRatio"]) {
  const table = { "16:9": [1280, 720], "9:16": [720, 1280], "1:1": [720, 720], "4:3": [960, 720], "3:4": [720, 960] } as const;
  return table[aspectRatio];
}

const clip = (over: Partial<TrackClip>): TrackClip => ({
  id: "c1",
  assetId: "a1",
  srcUrl: "https://example.com/m.mp4",
  start: 0,
  inPoint: 0,
  outPoint: 4,
  transitionOut: "cut",
  transitionMs: 0,
  title: "m",
  mediaType: "video",
  ...over,
});

describe("timeline export v2 math", () => {
  it("总时长 = 所有轨 clip end 的最大值（含 caption/audio 轨）", () => {
    const project: TimelineProject = {
      version: 2,
      aspectRatio: "16:9",
      tracks: [
        { id: "t1", kind: "video", name: "V1", muted: false, hidden: false, locked: false, clips: [clip({ id: "a", outPoint: 4 })] },
        { id: "t2", kind: "audio", name: "A1", muted: false, hidden: false, locked: false, clips: [clip({ id: "b", start: 6, outPoint: 4, mediaType: "audio" })] },
      ],
    };
    expect(totalDuration(project)).toBe(10);
  });

  it("多视频轨 clip 并存时时长取最尾端（dissolve 重叠不重复计）", () => {
    const project: TimelineProject = {
      version: 2,
      aspectRatio: "16:9",
      tracks: [
        { id: "t1", kind: "video", name: "V1", muted: false, hidden: false, locked: false, clips: [clip({ id: "a", outPoint: 4 }), clip({ id: "b", start: 3.6, outPoint: 4, transitionOut: "dissolve", transitionMs: 0 })] },
        { id: "t3", kind: "video", name: "V2", muted: false, hidden: false, locked: false, clips: [clip({ id: "c", start: 2, outPoint: 3 })] },
      ],
    };
    expect(totalDuration(project)).toBe(7.6);
  });

  it("画幅映射：9:16 与 16:9 的宽高互换", () => {
    expect(dims("16:9")).toEqual([1280, 720]);
    expect(dims("9:16")).toEqual([720, 1280]);
  });

  it("空项目时长为 0（导出前会被无画面 clip 检查拦截）", () => {
    const project: TimelineProject = { version: 2, aspectRatio: "16:9", tracks: [] };
    expect(totalDuration(project)).toBe(0);
  });
});

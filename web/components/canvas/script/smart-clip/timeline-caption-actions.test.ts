import { describe, expect, test, vi } from "vitest";
import { createTrack } from "./timeline-ops";
import type { TimelineProject, TimelineSelection } from "./timeline-model";
import { importSrtCaptions, serializeCaptionTrackSrt } from "./timeline-caption-actions";

function emptyTimeline(): TimelineProject {
  return {
    version: 2,
    aspectRatio: "16:9",
    tracks: [createTrack("video", "视频轨 1"), createTrack("caption", "字幕轨 1")],
  };
}

describe("timeline-caption-actions SRT I/O", () => {
  test("imports SRT captions in one commit, selects added clips, and round-trips export", () => {
    let project = emptyTimeline();
    const captionTrackId = project.tracks[1].id;
    const commit = vi.fn((mutate: (p: TimelineProject) => TimelineProject) => {
      project = mutate(project);
    });
    const onSelect = vi.fn((_sel: TimelineSelection) => {});

    const srt = [
      "1",
      "00:00:00,500 --> 00:00:02,000",
      "雨夜天台，霓虹闪烁。",
      "",
      "2",
      "00:00:03,000 --> 00:00:05,500",
      "林澈：别动。",
      "",
    ].join("\n");

    const count = importSrtCaptions(commit, onSelect, srt, captionTrackId);
    expect(count).toBe(2);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(project.tracks[1].clips).toHaveLength(2);
    expect(onSelect).toHaveBeenCalledWith({
      kind: "clip",
      ids: project.tracks[1].clips.map((clip) => clip.id),
    });

    const exported = serializeCaptionTrackSrt(project, captionTrackId);
    expect(exported).toBe(srt);
  });

  test("returns 0 and does not commit on empty or malformed SRT", () => {
    const commit = vi.fn();
    const onSelect = vi.fn();
    expect(importSrtCaptions(commit, onSelect, "not an srt file")).toBe(0);
    expect(commit).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  test("returns empty string when caption track has no text clips", () => {
    expect(serializeCaptionTrackSrt(emptyTimeline())).toBe("");
  });
});

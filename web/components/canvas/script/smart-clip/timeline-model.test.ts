import assert from "node:assert/strict";
import { describe, test } from "vitest";

import type { FilmShotRow } from "../film-tab";
import {
  clipDuration, clipEnd, timelineDuration, timelineIssues, visibleAt, firstTrackOfKind,
  type TimelineProject, type TrackClip,
} from "./timeline-model";
import {
  addCaptionItem, addClipToTrack, addTrack, createTrack, duplicateClips, moveClip, moveClips,
  pushTimelineHistory, redoTimeline, removeClips, setBgmClip, setTrackFlag, splitClipsAt,
  trimClip, undoTimeline, updateClip, EMPTY_TIMELINE_HISTORY,
} from "./timeline-ops";
import { createTimelineFromRows, migrateTimelineDocument, parseTimeline, storyboardRowsKey } from "./timeline-io";

function row(number: number, patch: Partial<FilmShotRow> = {}): FilmShotRow {
  return {
    number, title: `镜头${number}`, sceneId: "sc_1", sceneHeading: "场一",
    videoUrl: `https://storage/${number}.mp4`, assetId: `ast_${number}`, videoNodeId: `node_v${number}`,
    dialogue: "", durationSeconds: 5, measured: true, transition: "cut", ready: true, ...patch,
  };
}

const vTrack = (p: TimelineProject) => p.tracks.find((t) => t.kind === "video")!;
const aTrack = (p: TimelineProject) => p.tracks.find((t) => t.kind === "audio")!;
const cTrack = (p: TimelineProject) => p.tracks.find((t) => t.kind === "caption")!;
const vClip = (p: TimelineProject, i: number) => vTrack(p).clips[i];
const clipOf = (p: TimelineProject, id: string) => p.tracks.flatMap((t) => t.clips).find((c) => c.id === id);

const mediaClip = (id: string, start: number, duration = 5, patch: Partial<TrackClip> = {}): TrackClip => ({
  id, assetId: `ast_${id}`, srcUrl: `https://storage/${id}.mp4`, start, inPoint: 0, outPoint: duration,
  transitionOut: "cut", transitionMs: 500, title: id, ...patch,
});

describe("createTimelineFromRows v2", () => {
  test("默认三轨：video 顺排 + 空 audio + 空 caption；只收就绪镜、match-cut 归 cut、时长下限", () => {
    const project = createTimelineFromRows([
      row(1), row(2, { transition: "dissolve" }), row(3, { transition: "match-cut" }),
      row(4, { ready: false, videoUrl: undefined, assetId: undefined }), row(5, { durationSeconds: 0 }),
    ], "9:16");
    assert.equal(project.version, 2);
    assert.equal(project.aspectRatio, "9:16");
    assert.deepEqual(project.tracks.map((t) => t.kind), ["video", "audio", "caption"]);
    const clips = vTrack(project).clips;
    assert.deepEqual(clips.map((c) => c.id), ["clip_1_0", "clip_2_1", "clip_3_2", "clip_5_3"]);
    // transitionOut=dissolve 出转场：clip_2 把 clip_3 拉入 500ms 窗 → start = 0 / 5 / 9.5 / 14.5
    assert.deepEqual(clips.map((c) => c.start), [0, 5, 9.5, 14.5]);
    assert.equal(clips[1].transitionOut, "dissolve");
    assert.equal(clips[2].transitionOut, "cut");
    assert.equal(clips[3].outPoint, 0.5);
    assert.equal(clips[0].sourceNodeId, "node_v1");
    assert.equal(aTrack(project).clips.length, 0);
    assert.equal(cTrack(project).clips.length, 0);
    assert.deepEqual(timelineIssues(project), []);
  });

  test("storyboardRowsKey：同构同指纹，改镜序/时长/转场即变", () => {
    const rows = [row(1), row(2, { transition: "dissolve" })];
    const key = storyboardRowsKey(rows);
    assert.equal(storyboardRowsKey([...rows]), key);
    assert.notEqual(storyboardRowsKey([row(1), row(2)]), key);
    assert.notEqual(storyboardRowsKey([row(1, { durationSeconds: 6 }), row(2, { transition: "dissolve" })]), key);
  });
});

describe("moveClip / moveClips", () => {
  const base = () => createTimelineFromRows([row(1), row(2), row(3)], "16:9");

  test("同轨自由定位：贴边钳制，不允许非转场重叠", () => {
    const p = base();
    // 拖到与 clip_2 重叠的位置 → 钳到最近可行贴边（clip_2 右侧 10s）
    const moved = moveClip(p, "clip_3_2", { start: 6 });
    assert.equal(clipOf(moved, "clip_3_2")?.start, 10);
    assert.deepEqual(timelineIssues(moved), []);
    // 负位置：0 仍与 clip_1 重叠 → 收敛到 clip_1 后贴边 5
    const zero = moveClip(p, "clip_2_1", { start: -3 });
    assert.equal(clipOf(zero, "clip_2_1")?.start, 5);
    assert.deepEqual(timelineIssues(zero), []);
  });

  test("dissolve 转场窗内允许重叠落位", () => {
    const p = updateClip(base(), "clip_1_0", { transitionOut: "dissolve", transitionMs: 1000 });
    // clip_2 已压入 1s 窗（start=4）；手动再拖到 start 4.2 → 重叠 0.8 ≤ 1s 合法
    const moved = moveClip(p, "clip_2_1", { start: 4.2 });
    assert.equal(clipOf(moved, "clip_2_1")?.start, 4.2);
    assert.deepEqual(timelineIssues(moved), []);
    // 拖到重叠 1.5s → 越窗 → 钳到窗内最近位
    const over = moveClip(p, "clip_2_1", { start: 3.5 });
    const c2 = clipOf(over, "clip_2_1")!;
    assert.ok(clipEnd(clipOf(over, "clip_1_0")!) - c2.start <= 1 + 1e-6);
    assert.deepEqual(timelineIssues(over), []);
  });

  test("跨轨移动只放行同 kind；锁定轨拒绝", () => {
    let p = addTrack(base(), "video");
    const second = p.tracks.filter((t) => t.kind === "video")[1];
    const moved = moveClip(p, "clip_2_1", { trackId: second.id, start: 1 });
    assert.equal(moved.tracks[1].clips[0]?.id, "clip_2_1");
    assert.equal(moved.tracks[1].clips[0]?.start, 1);
    assert.equal(vTrack(moved).clips.length, 2);
    assert.deepEqual(timelineIssues(moved), []);
    // 跨到 audio 轨 → kind 不匹配，回落源轨按横向落位钳制（7 撞 clip_2 → 0 贴头）
    const wrong = moveClip(p, "clip_1_0", { trackId: aTrack(p).id, start: 7 });
    assert.equal(aTrack(wrong).clips.length, 0);
    assert.equal(clipOf(wrong, "clip_1_0")?.start, 0);
    // 锁定目标轨拒绝换轨：落回源轨最近可行位（2 撞 clip_1 → 5 贴边）
    p = setTrackFlag(p, second.id, { locked: true });
    const locked = moveClip(p, "clip_2_1", { trackId: second.id, start: 2 });
    assert.equal(locked.tracks[1].clips.length, 0);
    assert.equal(clipOf(locked, "clip_2_1")?.start, 5);
  });

  test("多选组拖：共用 dt，受阻 clip 钳到最近可行位", () => {
    const p = base();
    const moved = moveClips(p, ["clip_1_0", "clip_2_1"], 1.5);
    assert.equal(clipOf(moved, "clip_1_0")?.start, 1.5);
    // clip_2 期望 6.5 → 与 clip_3 越窗重叠 → 最近可行位 clip_3 后 15
    assert.equal(clipOf(moved, "clip_2_1")?.start, 15);
    assert.deepEqual(timelineIssues(moved), []);
  });

  test("duplicateClips：Ctrl 拖拽复制 → 新 id 落到偏移位的最近可行位", () => {
    const p = base();
    const dup = duplicateClips(p, ["clip_2_1"], 5);
    assert.equal(vTrack(dup).clips.length, 4);
    const copy = vTrack(dup).clips.find((c) => c.id !== "clip_2_1" && c.title === "镜头2")!;
    assert.notEqual(copy.id, "clip_2_1");
    assert.equal(copy.start, 15); // want 10 撞 clip_3 → clip_3 后贴边
    assert.deepEqual(timelineIssues(dup), []);
  });
});

describe("trimClip", () => {
  const base = () => createTimelineFromRows([row(1, { durationSeconds: 6 }), row(2, { durationSeconds: 4 })], "16:9");

  test("右缘：out 钳 [in+0.5, 源长/下一 clip 重叠窗]", () => {
    const p = base();
    assert.equal(trimClip(p, "clip_1_0", { outPoint: 4.2 }).tracks[0].clips[0].outPoint, 4.2);
    assert.equal(clipDuration(trimClip(p, "clip_1_0", { outPoint: 0.1 }).tracks[0].clips[0]), 0.5);
    // cut 相邻：clip_1 end ≤ clip_2.start=6 → out ≤ 6
    const extended = trimClip(p, "clip_1_0", { outPoint: 8 });
    assert.equal(extended.tracks[0].clips[0].outPoint, 6);
    assert.deepEqual(timelineIssues(extended), []);
    // dissolve 已把 clip_2 拉进 1s 窗（start=5）：end ≤ 5+1=6 → out ≤ 6
    const dis = updateClip(p, "clip_1_0", { transitionOut: "dissolve", transitionMs: 1000 });
    assert.equal(trimClip(dis, "clip_1_0", { outPoint: 8 }).tracks[0].clips[0].outPoint, 6);
    // 源长上限
    assert.equal(trimClip(p, "clip_1_0", { outPoint: 9 }, 5).tracks[0].clips[0].outPoint, 5);
  });

  test("左缘拖动：start/in 同步，in≥0、时长≥0.5、不越前 clip 转场窗", () => {
    const p = base(); // c1 [0,6) c2 [6,10)
    // 右拖（收缩）：start/in 同步 +2
    const shrink = trimClip(p, "clip_2_1", { start: 8, inPoint: 2 });
    assert.equal(clipOf(shrink, "clip_2_1")!.start, 8);
    assert.equal(clipOf(shrink, "clip_2_1")!.inPoint, 2);
    // 左扩受 in≥0 顶住 → 无变化
    const neg = trimClip(p, "clip_2_1", { start: 3, inPoint: -3 });
    assert.equal(clipOf(neg, "clip_2_1")!.inPoint, 0);
    assert.equal(clipOf(neg, "clip_2_1")!.start, 6);
    // 时长下限：右拖到 dur-0.5 即停
    const over = trimClip(p, "clip_2_1", { start: 9.8, inPoint: 3.8 });
    assert.equal(clipDuration(clipOf(over, "clip_2_1")!), 0.5);
    // 前 clip 转场窗钳制：c1 dissolve 500ms → c2.start 最低 6-0.5=5.5（需 in 头部空间才能到界）
    const dis = updateClip(p, "clip_1_0", { transitionOut: "dissolve", transitionMs: 500 });
    const spaced = moveClip(dis, "clip_2_1", { start: 7 }); // 间隙 [6,7)
    const headroom = trimClip(spaced, "clip_2_1", { inPoint: 2 }); // in=2,out=4,dur2
    const pulled = trimClip(headroom, "clip_2_1", { start: 4, inPoint: -1 });
    const c2 = clipOf(pulled, "clip_2_1")!;
    assert.equal(c2.start, 5.5); // dx 钳到 -1.5（prev 转场窗）
    assert.equal(c2.inPoint, 0.5);
    assert.deepEqual(timelineIssues(pulled), []);
  });

  test("in-only 编辑（inspector）：out 锚定", () => {
    const p = base();
    const trimmed = trimClip(p, "clip_1_0", { inPoint: 9 });
    assert.equal(trimmed.tracks[0].clips[0].inPoint, 5.5);
    assert.equal(trimmed.tracks[0].clips[0].outPoint, 6);
    assert.equal(trimClip(p, "clip_none", { outPoint: 1 }), p);
  });
});

describe("splitClipsAt", () => {
  const base = () => createTimelineFromRows([row(1, { durationSeconds: 6 }), row(2, { durationSeconds: 4 })], "16:9");

  test("S 劈切：命中 clip 一分为二，左段 cut、右段继承 id 换新、窗口连续", () => {
    const p = base();
    const split = splitClipsAt(p, 2);
    const clips = vTrack(split).clips;
    assert.equal(clips.length, 3);
    const [left, right] = clips;
    assert.equal(left.id, "clip_1_0");
    assert.deepEqual([left.start, left.inPoint, left.outPoint], [0, 0, 2]);
    assert.equal(left.transitionOut, "cut");
    assert.notEqual(right.id, left.id);
    assert.deepEqual([right.start, right.inPoint, right.outPoint], [2, 2, 6]);
    assert.deepEqual(timelineIssues(split), []);
  });

  test("边界不劈：t 贴边/两侧不足 0.5s/未命中 → 原样；onlyIds 过滤；locked 轨跳过", () => {
    const p = base();
    assert.equal(splitClipsAt(p, 0.2), p); // 左段不足 0.5
    assert.equal(splitClipsAt(p, 5.8), p); // 右段不足 0.5
    assert.equal(splitClipsAt(p, 11), p); // 超出总时长未命中
    assert.equal(vTrack(splitClipsAt(p, 7)).clips.length, 3); // 命中 clip_2 即切
    const selOnly = splitClipsAt(p, 2, new Set(["clip_2_1"]));
    assert.equal(selOnly, p); // clip_1 不在选中集
    const locked = setTrackFlag(p, vTrack(p).id, { locked: true });
    assert.equal(splitClipsAt(locked, 2), locked);
  });

  test("dissolve 重叠窗内不劈切", () => {
    const p = updateClip(base(), "clip_1_0", { transitionOut: "dissolve", transitionMs: 1000 });
    // clip_2 start 被拉到 5（重叠 1s，窗 [5,6)）；t=5.5 在窗内 → clip_1 不劈
    const split = splitClipsAt(p, 5.5);
    assert.equal(split, p);
  });
});

describe("updateClip / addClipToTrack / removeClips / tracks", () => {
  const base = () => createTimelineFromRows([row(1, { durationSeconds: 5 }), row(2, { durationSeconds: 5 })], "16:9");

  test("转场直改推拉相邻 clip：cut→dissolve 压入转场窗，dissolve→cut 回贴边", () => {
    const p = base();
    const dis = updateClip(p, "clip_1_0", { transitionOut: "dissolve", transitionMs: 1000 });
    assert.equal(clipOf(dis, "clip_2_1")?.start, 4); // 5 - 1s 窗
    const cut = updateClip(dis, "clip_1_0", { transitionOut: "cut" });
    assert.equal(clipOf(cut, "clip_2_1")?.start, 5);
    // 只改 ms：重叠窗跟随
    const resized = updateClip(dis, "clip_1_0", { transitionMs: 2000 });
    assert.equal(clipOf(resized, "clip_2_1")?.start, 3);
    assert.deepEqual(timelineIssues(resized), []);
    // ms 钳界 [100,2000] 且 ≤ min(两侧时长)
    assert.equal(updateClip(dis, "clip_1_0", { transitionMs: 9999 }).tracks[0].clips[0].transitionMs, 2000);
    assert.equal(updateClip(dis, "clip_1_0", { transitionMs: 1 }).tracks[0].clips[0].transitionMs, 100);
  });

  test("addClipToTrack / removeClips / addCaptionItem", () => {
    let p = base();
    p = addClipToTrack(p, aTrack(p).id, mediaClip("mus_1", 2, 8, { volume: 0.6 }));
    assert.equal(aTrack(p).clips.length, 1);
    assert.equal(aTrack(p).clips[0].start, 2);
    // 投递重叠位 → 钳贴边
    p = addClipToTrack(p, aTrack(p).id, mediaClip("mus_2", 3, 8));
    assert.equal(aTrack(p).clips[1].start, 10);
    assert.deepEqual(timelineIssues(p), []);
    // 多选删除
    const removed = removeClips(p, ["clip_1_0", "mus_1"]);
    assert.equal(clipOf(removed, "clip_1_0"), undefined);
    assert.equal(aTrack(removed).clips.length, 1);
    // 字幕轨落字幕
    const cap = addCaptionItem(removed, { start: 1, duration: 2, text: "你好世界" });
    assert.equal(cTrack(cap).clips.length, 1);
    assert.equal(cTrack(cap).clips[0].text, "你好世界");
    assert.deepEqual(timelineIssues(cap), []);
  });

  test("setBgmClip：替换 role=bgm clip；音频轨自动创建", () => {
    let p = base();
    p = removeTrackSafe(p, "audio");
    p = setBgmClip(p, { assetId: "a1", srcUrl: "https://x/bgm.mp3", title: "配乐", volume: 0.6 });
    assert.equal(aTrack(p).clips.length, 1);
    assert.equal(aTrack(p).clips[0].role, "bgm");
    p = setBgmClip(p, { assetId: "a2", srcUrl: "https://x/b2.mp3", title: "配乐2", volume: 0.4 });
    assert.equal(aTrack(p).clips.length, 1);
    assert.equal(aTrack(p).clips[0].assetId, "a2");
    p = setBgmClip(p, undefined);
    assert.equal(aTrack(p).clips.length, 0);
  });
});

function removeTrackSafe(p: TimelineProject, kind: "audio" | "video" | "caption") {
  return { ...p, tracks: p.tracks.filter((t) => t.kind !== kind) };
}

describe("undo / redo", () => {
  test("push/undo/redo 栈语义", () => {
    const p0 = createTimelineFromRows([row(1)], "16:9");
    const p1 = updateClip(p0, "clip_1_0", { title: "改" });
    const h1 = pushTimelineHistory(EMPTY_TIMELINE_HISTORY, p0);
    const undone = undoTimeline(h1, p1)!;
    assert.equal(undone.project, p0);
    const redone = redoTimeline(undone.history, undone.project)!;
    assert.equal(redone.project, p1);
    assert.equal(undoTimeline(EMPTY_TIMELINE_HISTORY, p1), null);
    assert.equal(redoTimeline(EMPTY_TIMELINE_HISTORY, p1), null);
  });
});

describe("序列化 / 迁移", () => {
  test("parseTimeline 往返：v2 文档 round-trip 保持", () => {
    const p = createTimelineFromRows([row(1, { transition: "dissolve" }), row(2)], "9:16");
    const withAudio = addClipToTrack(p, aTrack(p).id, mediaClip("mus", 1, 4, { volume: 0.5 }));
    const round = parseTimeline(JSON.parse(JSON.stringify(withAudio)));
    assert.deepEqual(round, withAudio);
    assert.equal(parseTimeline({ version: 1, clips: [] }), null);
    assert.equal(parseTimeline({ version: 2, tracks: [{ id: "t", kind: "alien", clips: [] }], aspectRatio: "16:9" }), null);
    // 不变量违例文档拒绝
    const bad = JSON.parse(JSON.stringify(withAudio));
    bad.tracks[0].clips[0].start = 99; // start 回退
    assert.equal(parseTimeline(bad), null);
  });

  test("migrateTimelineDocument：v1 clips 顺序重排 + bgm 落音频轨", () => {
    const v1 = {
      version: 1, aspectRatio: "16:9",
      clips: [
        { id: "clip_1", assetId: "a1", srcUrl: "u1", inPoint: 0, outPoint: 5, transitionOut: "dissolve", transitionMs: 500, title: "一" },
        { id: "clip_2", assetId: "a2", srcUrl: "u2", inPoint: 1, outPoint: 4, transitionOut: "cut", transitionMs: 500, title: "二" },
      ],
      bgm: { id: "bgm_1", assetId: "bg1", srcUrl: "bgm.mp3", volume: 0.6, loop: true, offsetMs: 1000 },
    };
    const p = migrateTimelineDocument(v1)!;
    assert.equal(p.version, 2);
    assert.deepEqual(vTrack(p).clips.map((c) => c.start), [0, 4.5]);
    assert.equal(aTrack(p).clips.length, 1);
    assert.equal(aTrack(p).clips[0].start, 1);
    assert.equal(aTrack(p).clips[0].role, "bgm");
    assert.deepEqual(timelineIssues(p), []);
    assert.equal(migrateTimelineDocument({ version: 3 }), null);
  });
});

describe("visibleAt / timelineDuration v2", () => {
  test("显式 start：cut 单镜、dissolve 窗交叉透明度、间隙黑帧", () => {
    const clips = [
      mediaClip("a", 0, 5, { transitionOut: "dissolve", transitionMs: 1000 }),
      mediaClip("b", 4, 4), // 重叠窗 [4,5)
      mediaClip("c", 12, 3), // 间隙 [8,12)
    ];
    assert.deepEqual(visibleAt(clips, 2), [{ index: 0, opacity: 1 }]);
    assert.deepEqual(visibleAt(clips, 4.5), [{ index: 0, opacity: 0.5 }, { index: 1, opacity: 0.5 }]);
    assert.deepEqual(visibleAt(clips, 6), [{ index: 1, opacity: 1 }]);
    assert.deepEqual(visibleAt(clips, 10), []); // 间隙
    assert.deepEqual(visibleAt(clips, 13), [{ index: 2, opacity: 1 }]);
  });

  test("timelineDuration = 全轨最大 clip end（跨轨自由位）", () => {
    const p = createTimelineFromRows([row(1, { durationSeconds: 5 }), row(2, { durationSeconds: 5 })], "16:9");
    assert.equal(timelineDuration(p), 10);
    const tail = addClipToTrack(p, aTrack(p).id, mediaClip("m", 20, 4));
    assert.equal(timelineDuration(tail), 24);
    assert.equal(timelineDuration({ tracks: [] }), 0);
  });

  test("createTrack/addTrack/setTrackFlag 基础语义", () => {
    const t = createTrack("audio");
    assert.equal(t.kind, "audio");
    let p = createTimelineFromRows([row(1)], "16:9");
    p = addTrack(p, "video");
    assert.equal(p.tracks.filter((x) => x.kind === "video").length, 2);
    const flagged = setTrackFlag(p, t.id, { muted: true }); // 不存在的轨 → 原样
    assert.deepEqual(flagged.tracks.map((x) => x.id), p.tracks.map((x) => x.id));
    const muted = setTrackFlag(p, aTrack(p).id, { muted: true });
    assert.equal(firstTrackOfKind(muted, "audio")!.muted, true);
    assert.equal(firstTrackOfKind(muted, "audio")?.id, aTrack(p).id);
  });
});

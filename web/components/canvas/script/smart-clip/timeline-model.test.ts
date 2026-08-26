import assert from "node:assert/strict";
import { test } from "vitest";

import type { FilmShotRow } from "../film-tab";
import {
  clipDuration, clipStarts, createTimelineFromRows, removeClip, reorderClip, setBgm,
  timelineDuration, timelineIssues, trimClip, updateClip, visibleAt,
} from "./timeline-model";

function row(number: number, patch: Partial<FilmShotRow> = {}): FilmShotRow {
  return {
    number, title: `镜头${number}`, sceneId: "sc_1", sceneHeading: "场一",
    videoUrl: `https://storage/${number}.mp4`, assetId: `ast_${number}`,
    dialogue: "", durationSeconds: 5, measured: true, transition: "cut", ready: true, ...patch,
  };
}

const clip = (project: ReturnType<typeof createTimelineFromRows>, i: number) => project.clips[i];

test("createTimelineFromRows：只收就绪镜、match-cut 归 cut、时长下限 0.5s、弱引用 shotId 缺省", () => {
  const project = createTimelineFromRows([
    row(1),
    row(2, { transition: "dissolve" }),
    row(3, { transition: "match-cut" }),
    row(4, { ready: false, videoUrl: undefined, assetId: undefined }),
    row(5, { durationSeconds: 0 }),
  ], "9:16");
  assert.deepEqual(project.clips.map((c) => c.id), ["clip_1", "clip_2", "clip_3", "clip_5"]);
  assert.equal(project.aspectRatio, "9:16");
  assert.equal(project.version, 1);
  assert.equal(clip(project, 0).transitionOut, "cut");
  assert.equal(clip(project, 1).transitionOut, "dissolve");
  assert.equal(clip(project, 1).transitionMs, 500);
  assert.equal(clip(project, 2).transitionOut, "cut");
  assert.equal(clip(project, 3).outPoint, 0.5);
  assert.equal(clip(project, 0).shotId, undefined);
  assert.deepEqual(timelineIssues(project), []);
});

test("时长与起始时间：dissolve 重叠逐镜扣减，总时长 = Σ时长 − Σ重叠", () => {
  const project = createTimelineFromRows([
    row(1, { durationSeconds: 5, transition: "dissolve" }), // 尾部 0.5s 与镜 2 重叠
    row(2, { durationSeconds: 4, transition: "dissolve" }), // 尾部 0.5s 与镜 3 重叠
    row(3, { durationSeconds: 3 }),
  ], "16:9");
  assert.deepEqual(clipStarts(project.clips), [0, 4.5, 8]);
  assert.equal(timelineDuration(project), 11); // 12 − 0.5 − 0.5
  // cut 链无扣减
  const cuts = createTimelineFromRows([row(1), row(2)], "16:9");
  assert.equal(timelineDuration(cuts), 10);
  assert.equal(timelineDuration({ clips: [] }), 0);
});

test("reorderClip：搬移 + 越界钳制 + 同位 no-op 返回原引用；dissolve 压相邻时长时收敛", () => {
  const base = updateClip(createTimelineFromRows([
    row(1, { durationSeconds: 5, transition: "dissolve" }),
    row(2, { durationSeconds: 4 }),
    row(3, { durationSeconds: 0.2 }), // 创建即钳到 0.5s 最短窗
  ], "16:9"), "clip_1", { transitionMs: 2000 });
  assert.equal(reorderClip(base, 1, 1), base);
  const moved = reorderClip(base, 0, 1);
  assert.deepEqual(moved.clips.map((c) => c.id), ["clip_2", "clip_1", "clip_3"]);
  // clip_1(dissolve 2000ms) 现在邻接 clip_3(0.5s) → transitionMs 收敛到 500
  assert.equal(moved.clips.find((c) => c.id === "clip_1")?.transitionMs, 500);
  assert.deepEqual(timelineIssues(moved), []);
  assert.deepEqual(reorderClip(base, 0, 99).clips.map((c) => c.id), ["clip_2", "clip_3", "clip_1"]);
  assert.equal(reorderClip(base, -1, 0), base);
});

test("trimClip：in≥0、out≥in+0.5、源长上限；越界请求钳到最近合法值而非拒绝", () => {
  const base = createTimelineFromRows([row(1, { durationSeconds: 6 })], "16:9");
  // 常规改出点
  assert.deepEqual(trimClip(base, "clip_1", { outPoint: 4.2 }).clips[0], { ...base.clips[0], outPoint: 4.2 });
  // out 低于 in+0.5 → 钳到 0.5s
  assert.equal(clipDuration(trimClip(base, "clip_1", { outPoint: 0.1 }).clips[0]), 0.5);
  // in 负数 → 0；in-only 编辑 out 锚定：in 最多顶到 out−0.5
  assert.equal(trimClip(base, "clip_1", { inPoint: -3 }).clips[0].inPoint, 0);
  assert.equal(clipDuration(trimClip(base, "clip_1", { inPoint: 9 }).clips[0]), 0.5);
  assert.equal(trimClip(base, "clip_1", { inPoint: 9 }).clips[0].inPoint, 5.5);
  assert.equal(trimClip(base, "clip_1", { inPoint: 9 }).clips[0].outPoint, 6);
  // 源长 5s：out 请求 9 → 5；in 请求 5 → 4.5
  const capped = trimClip(base, "clip_1", { outPoint: 9, inPoint: 5 }, 5);
  assert.equal(capped.clips[0].outPoint, 5);
  assert.equal(capped.clips[0].inPoint, 4.5);
  assert.equal(trimClip(base, "clip_none", { outPoint: 1 }), base);
  assert.deepEqual(timelineIssues(capped), []);
});

test("updateClip：标题/转场直改，transitionMs 钳到 [100,2000] 且不压自身时长", () => {
  const base = createTimelineFromRows([row(1, { durationSeconds: 5 }), row(2)], "16:9");
  const titled = updateClip(base, "clip_1", { title: "新标题" });
  assert.equal(titled.clips[0].title, "新标题");
  const dissolved = updateClip(titled, "clip_1", { transitionOut: "dissolve", transitionMs: 9999 });
  assert.equal(dissolved.clips[0].transitionOut, "dissolve");
  assert.equal(dissolved.clips[0].transitionMs, 2000);
  assert.equal(updateClip(dissolved, "clip_1", { transitionMs: 1 }).clips[0].transitionMs, 100);
  // dissolve 时长压不过自身 0.5s 片段（in-only 锚定 out，最短窗 0.5s）
  const tiny = trimClip(dissolved, "clip_1", { inPoint: 4.8 }, 5);
  assert.equal(clipDuration(tiny.clips[0]), 0.5);
  assert.equal(tiny.clips[0].transitionMs, 500); // min(2000, 500, 5000)
  assert.deepEqual(timelineIssues(tiny), []);
});

test("removeClip / setBgm：删除联动 dissolve 收敛；BGM 整体替换与清空", () => {
  const base = createTimelineFromRows([row(1, { transition: "dissolve" }), row(2), row(3)], "16:9");
  const removed = removeClip(base, "clip_2");
  assert.deepEqual(removed.clips.map((c) => c.id), ["clip_1", "clip_3"]);
  assert.deepEqual(timelineIssues(removed), []);
  assert.equal(removeClip(base, "clip_9"), base);
  const withBgm = setBgm(base, { id: "bgm_1", assetId: "aud_1", srcUrl: "https://storage/bgm.mp3", volume: 0.6, loop: true, offsetMs: 0 });
  assert.equal(withBgm.bgm?.assetId, "aud_1");
  assert.equal(setBgm(withBgm, undefined).bgm, undefined);
  assert.equal(timelineDuration(withBgm), timelineDuration(base));
});

test("visibleAt：cut 边界单镜；dissolve 重叠窗双镜交叉且透明度和为 1；t 越界钳制", () => {
  const project = createTimelineFromRows([
    row(1, { durationSeconds: 5, transition: "dissolve" }), // 重叠窗 [4.5, 5)
    row(2, { durationSeconds: 4 }),
  ], "16:9");
  assert.deepEqual(visibleAt(project.clips, 2), [{ index: 0, opacity: 1 }]);
  // 边界前一刻：进入镜淡入 p=0.2，出场镜 0.8
  assert.deepEqual(visibleAt(project.clips, 4.6), [{ index: 0, opacity: 0.8 }, { index: 1, opacity: 0.2 }]);
  assert.deepEqual(visibleAt(project.clips, 5), [{ index: 1, opacity: 1 }]);
  assert.deepEqual(visibleAt(project.clips, 8.9), [{ index: 1, opacity: 1 }]);
  assert.deepEqual(visibleAt(project.clips, 99), [{ index: 1, opacity: 1 }]);
  assert.deepEqual(visibleAt(project.clips, -1), [{ index: 0, opacity: 1 }]);
  assert.deepEqual(visibleAt([], 1), []);
  const cuts = createTimelineFromRows([row(1), row(2)], "16:9");
  assert.deepEqual(visibleAt(cuts.clips, 4.999), [{ index: 0, opacity: 1 }]);
  assert.deepEqual(visibleAt(cuts.clips, 5), [{ index: 1, opacity: 1 }]);
});

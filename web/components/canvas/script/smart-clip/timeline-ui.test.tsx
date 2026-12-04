/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { FilmTab, type FilmShotRow } from "../film-tab";
import { computeFitZoom } from "./timeline-model";
import { createTimelineFromRows } from "./timeline-io";
import { TimelineEditor } from "./timeline-ui";
import { TimelineInspector } from "./timeline-inspector";

function row(number: number, patch: Partial<FilmShotRow> = {}): FilmShotRow {
  return {
    number, title: `镜头${number}`, sceneId: "sc_1", sceneHeading: "场一",
    videoUrl: `https://storage/${number}.mp4`, assetId: `ast_${number}`,
    dialogue: "", durationSeconds: 5, measured: true, transition: "cut", ready: true, ...patch,
  };
}

const ROWS = [
  row(1, { durationSeconds: 5 }),
  row(2, { durationSeconds: 4, transition: "dissolve" }),
  row(3, { durationSeconds: 3 }),
];

const base = {
  timelines: [{ id: "n_clip1", title: "成片 1" }],
  activeTimelineId: "n_clip1",
  onProjectChange: () => undefined,
  onSelectTimeline: () => undefined,
};

test("剪辑台渲染：工具条时长/画幅、多轨 clip 块与刻度、转场菱形、检查器概览、导出未接线禁用", () => {
  const project = createTimelineFromRows(ROWS, "9:16");
  const html = renderToStaticMarkup(<TimelineEditor {...base} project={project} />);
  // 工具条：时长 5+4−0.5+3=11.5s → formatTimecode 四舍五入 00:12；画幅 badge；导出未接线禁用
  assert.ok(html.includes('data-timeline-duration="00:12"'));
  assert.ok(html.includes('data-timeline-ratio="9:16"'));
  assert.ok(/disabled=""[^>]*data-timeline-export|data-timeline-export[^>]*disabled=""/.test(html));
  // 视频轨：三个 clip 块（clip_<镜号>_<序>）+ 秒级刻度（60px/s → 步长 1s）
  assert.ok(html.includes('data-timeline-clip="clip_1_0"'));
  assert.ok(html.includes('data-timeline-clip="clip_2_1"'));
  assert.ok(html.includes('data-timeline-clip="clip_3_2"'));
  assert.ok(html.includes('src="https://storage/2.mp4"'));
  assert.ok(html.includes(">00:05<"));
  // 只有 clip_2 带 dissolve 出点 → 唯一重叠对（2→3）出一个菱形
  assert.ok(html.includes('data-timeline-transition="clip_2_1"'));
  assert.ok(html.includes("data-timeline-playhead"));
  // 预览窗口：t=0 时每轨取当前 ±1（clip_3 不在初始窗口）
  assert.ok(html.includes('data-timeline-pv="'));
  // 检查器为按需浮层：无选中不渲染，工具条有「详情面板」开关
  assert.ok(!html.includes('data-timeline-inspector="'));
  assert.ok(html.includes('data-timeline-inspector-toggle'));
  // 概览态内容（直接渲染检查器验证契约）
  const overview = renderToStaticMarkup(
    <TimelineInspector project={project} selection={null} onCommit={() => undefined} onSelect={() => undefined} />,
  );
  assert.ok(overview.includes('data-timeline-inspector'));
  assert.ok(overview.includes("3 段"));
});

test("剪辑台空轨道：空槽提示 + 无转场菱形", () => {
  const project = createTimelineFromRows([row(1, { ready: false, videoUrl: undefined, assetId: undefined })], "16:9");
  const html = renderToStaticMarkup(<TimelineEditor {...base} project={project} />);
  assert.ok(html.includes("data-timeline-empty"));
  assert.ok(!html.includes("data-timeline-transition"));
});

test("成片 Tab 入口：就绪镜可用「剪辑」，无就绪镜或未接线禁用", () => {
  const tabBase = { projectId: "p1" as const, onPatchTransition: () => undefined, onJumpShot: () => undefined, onOpenEditor: () => undefined };
  const on = renderToStaticMarkup(<FilmTab {...tabBase} rows={ROWS} />);
  assert.ok(on.includes("剪辑"));
  // disabled 与 data 属性渲染顺序不定，双向匹配（同 film-tab.test 的写法）
  const clipEditDisabled = /disabled=""[^>]*data-film-clip-edit|data-film-clip-edit[^>]*disabled=""/;
  assert.ok(!clipEditDisabled.test(on));
  const off = renderToStaticMarkup(
    <FilmTab {...tabBase} rows={[row(2, { ready: false, videoUrl: undefined, assetId: undefined })]} />,
  );
  assert.ok(clipEditDisabled.test(off));
});

test("时间线提供一键适配全片缩放按钮与轨道语义类型标记", () => {
  const project = createTimelineFromRows(ROWS, "16:9");
  const html = renderToStaticMarkup(<TimelineEditor {...base} project={project} />);
  assert.ok(html.includes("data-timeline-fit-zoom"));
  assert.ok(html.includes('data-track-kind="video"'));

  assert.equal(computeFitZoom(0, 1200), 60);
  assert.equal(computeFitZoom(10, 1160), 100);
  assert.equal(computeFitZoom(1, 1600), 180);
  assert.equal(computeFitZoom(200, 1000), 20);
});

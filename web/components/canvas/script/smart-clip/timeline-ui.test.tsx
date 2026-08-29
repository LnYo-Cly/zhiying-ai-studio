/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { FilmTab, type FilmShotRow } from "../film-tab";
import { TimelineEditor } from "./timeline-ui";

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

test("剪辑台渲染：工具条时长/画幅、轨道 clip 块与刻度、BGM 轨、检查器概览、导出占位禁用", () => {
  const html = renderToStaticMarkup(<TimelineEditor rows={ROWS} aspectRatio="9:16" onExit={() => undefined} />);
  // 工具条：时长 5+4−0.5+3=11.5s → formatTimecode 四舍五入 00:12；画幅 badge；导出未接线禁用
  assert.ok(html.includes('data-timeline-duration="00:12"'));
  assert.ok(html.includes('data-timeline-ratio="9:16"'));
  assert.ok(/disabled=""[^>]*data-timeline-export|data-timeline-export[^>]*disabled=""/.test(html));
  // 轨道：三个 clip 块（含就绪镜源视频）+ 秒级刻度（60px/s → 步长 1s）
  assert.ok(html.includes('data-timeline-clip="clip_1"'));
  assert.ok(html.includes('data-timeline-clip="clip_2"'));
  assert.ok(html.includes('data-timeline-clip="clip_3"'));
  assert.ok(html.includes('src="https://storage/2.mp4"'));
  assert.ok(html.includes(">00:05<"));
  // 两处转场菱形 + BGM 轨占位 + 播放头
  assert.ok(html.includes('data-timeline-transition="0"'));
  assert.ok(html.includes('data-timeline-transition="1"'));
  assert.ok(html.includes("BGM 轨（工具条选择）"));
  assert.ok(html.includes("data-timeline-playhead"));
  // 预览：仅当前 ±1 clip 实例化（clip_3 不在初始窗口）
  assert.ok(html.includes('data-timeline-pv="0"'));
  assert.ok(html.includes('data-timeline-pv="1"'));
  assert.ok(!html.includes('data-timeline-pv="2"'));
  // 检查器概览
  assert.ok(html.includes('data-timeline-inspector="none"'));
  assert.ok(html.includes("3 段"));
});

test("剪辑台空轨道：虚线空槽 + 无转场菱形", () => {
  const html = renderToStaticMarkup(
    <TimelineEditor rows={[row(1, { ready: false, videoUrl: undefined, assetId: undefined })]} aspectRatio="16:9" onExit={() => undefined} />,
  );
  assert.ok(html.includes("data-timeline-empty"));
  assert.ok(html.includes("无片段"));
  assert.ok(!html.includes("data-timeline-transition"));
});

test("成片 Tab 入口：就绪镜可用「剪辑」，无就绪镜禁用", () => {
  const base = { projectId: "p1" as const, onPatchTransition: () => undefined, onJumpShot: () => undefined };
  const on = renderToStaticMarkup(<FilmTab {...base} rows={ROWS} />);
  assert.ok(on.includes("剪辑"));
  // disabled 与 data 属性渲染顺序不定，双向匹配（同 film-tab.test 的写法）
  const clipEditDisabled = /disabled=""[^>]*data-film-clip-edit|data-film-clip-edit[^>]*disabled=""/;
  assert.ok(!clipEditDisabled.test(on));
  const off = renderToStaticMarkup(
    <FilmTab {...base} rows={[row(2, { ready: false, videoUrl: undefined, assetId: undefined })]} />,
  );
  assert.ok(clipEditDisabled.test(off));
});

/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ShotCard } from "./shot-card";
import type { SceneSection, StoryboardShot } from "@/lib/zhiying/workflow-types";

const baseShot: StoryboardShot = {
  id: "sh1", number: 3, shotSize: "MS", cameraAngle: "eye", cameraMove: "orbit",
  visual: "雨中对峙", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: ["n_char"],
};
const scene: SceneSection = { id: "sc1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [], shots: [] };

const noop = () => undefined;
const baseProps = {
  shot: baseShot,
  scene,
  characterOptions: [{ id: "n_char", label: "林晚" }],
  compositionImages: [],
  directorCaptures: [],
  candidateThumbs: [] as { nodeId: string; url: string }[],
  videoCandidates: [] as { nodeId: string; url?: string }[],
  pending: undefined as "image" | "video" | undefined,
  onPatch: noop,
  onGenerateFirstFrame: noop,
  onGenerateVideo: noop,
  onLocalEdit: noop,
  onSelectCandidate: noop,
  onMakeVariant: noop,
};

test("T1 面上分层：镜号/景别/运镜箭头/时长在面上，焦距机位音效不在", () => {
  const html = renderToStaticMarkup(<ShotCard {...baseProps} />);
  assert.ok(html.includes("#3"));
  assert.ok(html.includes("中景"));
  assert.ok(html.includes("环绕"));
  assert.ok(html.includes("data-shot-move-glyph")); // 属性值 ↻ 会被静态标记转义，只断言属性在
  assert.ok(html.includes("画面描述")); // visual textarea placeholder
  assert.ok(!html.includes("焦距"));
  assert.ok(!html.includes("机位"));
  assert.ok(!html.includes("音效"));
  assert.ok(!html.includes('data-shot-ref-group="scene"')); // A2 场景行已删（场地点只在 shots-tab 场工具条）
  assert.ok(!html.includes('data-shot-ref-group="style"')); // A1 风格行已删（归属资产条 StyleRefSlot + 世界书）
});

test("T1 画面框画幅动态 + 空态「画面」按钮", () => {
  const html = renderToStaticMarkup(<ShotCard {...baseProps} aspectRatio="9:16" />);
  assert.ok(html.includes('style="aspect-ratio:9 / 16"'));
  assert.ok(html.includes("生成画面"));
  assert.ok(html.includes('data-shot-generate-image="new"'));
});

test("T2/S4 有画面 → 单按钮「重新生成」；帧点击开大图预览（不再触发生成视频）", () => {
  const html = renderToStaticMarkup(
    <ShotCard {...baseProps} candidateThumbs={[{ nodeId: "n_ff", url: "http://x/f.png" }]} shot={{ ...baseShot, firstFrameNodeId: "n_ff" }} />,
  );
  assert.ok(html.includes('data-shot-generate-image="regen"'));
  assert.ok(html.includes("重新生成"));
  assert.ok(html.includes('data-shot-frame-preview')); // 帧按钮 = 预览
  assert.ok(!html.includes("生成视频")); // 旧 hover「生成视频」消费语义已删
  assert.ok(!html.includes("上一张候选")); // 预览 Dialog 点击后才挂载
});

test("T1 台词行：有台词 violet 高亮 + 角色名前缀", () => {
  const html = renderToStaticMarkup(<ShotCard {...baseProps} shot={{ ...baseShot, dialogue: "别过来" }} />);
  assert.ok(html.includes("bg-violet-400/10"));
  assert.ok(html.includes("林晚："));
  const bare = renderToStaticMarkup(<ShotCard {...baseProps} />);
  assert.ok(!bare.includes("林晚："));
});

test("T1 候选条：缩略 + 选中标「画面」+ 动作菜单触发器（菜单内容开合才渲染）", () => {
  const html = renderToStaticMarkup(
    <ShotCard {...baseProps} candidateThumbs={[{ nodeId: "n_ff", url: "http://x/f.png" }]} shot={{ ...baseShot, firstFrameNodeId: "n_ff" }} />,
  );
  assert.ok(html.includes('data-shot-candidates'));
  assert.ok(html.includes("http://x/f.png"));
  assert.ok(html.includes(">画面</span>"));
  assert.ok(html.includes('aria-label="候选动作菜单"'));
});

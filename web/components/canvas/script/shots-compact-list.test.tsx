/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ShotsCompactList } from "./shots-compact-list";
import type { SceneSection } from "@/lib/zhiying/workflow-types";

const baseShot = { shotSize: "MS" as const, cameraAngle: "eye" as const, cameraMove: "static" as const, visual: "雨中对峙", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [] };
const scene: SceneSection = {
  id: "sc1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [],
  shots: [
    { ...baseShot, id: "sh1", number: 1 }, // 未生成
    { ...baseShot, id: "sh2", number: 2, firstFrameNodeId: "n_ff", dialogue: "别过来", }, // 就绪 + 缺配音
    { ...baseShot, id: "sh3", number: 3, firstFrameNodeId: "n_ff2", lastGenAssetIds: ["a1"], }, // 就绪（无 currentAssetIds 时不判过期）
  ],
};

const noop = () => undefined;
const props = {
  scenes: [scene],
  pending: {} as Record<string, "image" | "video">,
  shotMedia: () => [] as { nodeId: string; url?: string; kind: string; status: string }[],
  queueStatus: () => undefined,
  onJump: noop,
  onGenerateFirstFrame: noop,
  onDeleteShot: noop,
};

test("G9：单行镜序 + 状态徽章（未生成/就绪/缺配音）", () => {
  const html = renderToStaticMarkup(<ShotsCompactList {...props} />);
  assert.ok(html.includes('data-shot-compact="sh1"'));
  assert.ok(html.includes('data-compact-status="未生成"'));
  assert.ok(html.includes('data-compact-status="就绪"'));
  assert.ok(html.includes("缺配音"));
  assert.ok(html.includes("#2"));
  assert.ok(html.includes("中景"));
  assert.ok(html.includes("雨中对峙"));
});

test("G9：dangling 画面（有引用无缩略）→ 琥珀虚线边框占位", () => {
  const html = renderToStaticMarkup(<ShotsCompactList {...props} />);
  assert.ok(html.includes("border-amber-400/50"));
});

test("G9：引用过期（lastGenAssetIds ≠ 当前引用）→ 黄徽章", () => {
  const html = renderToStaticMarkup(
    <ShotsCompactList {...props} currentAssetIds={() => ["a2"]} />,
  );
  assert.ok(html.includes('data-compact-status="引用过期"'));
});

test("G9：生成中（pending）优先于未生成", () => {
  const html = renderToStaticMarkup(<ShotsCompactList {...props} pending={{ sh1: "image" }} />);
  assert.ok(html.includes('data-compact-status="生成中"'));
  assert.ok(!html.includes('data-compact-status="未生成"'));
});

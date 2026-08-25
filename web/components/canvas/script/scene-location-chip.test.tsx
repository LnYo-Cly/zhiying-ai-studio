/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { SceneLocationChip } from "./scene-location-chip";

const options = [
  { id: "node_scene_1", label: "雨夜天台" },
  { id: "node_img_1", label: "机位参考", url: "https://storage/cap.png" },
];

test("空态：地点引用 Popover 触发 chip", () => {
  const html = renderToStaticMarkup(<SceneLocationChip value={undefined} options={options} onPatch={() => undefined} />);
  assert.ok(html.includes('aria-label="添加地点引用"'));
});

test("已选：chip 变 Popover 触发器（打开可切「作为画面参考」/清除）", () => {
  const html = renderToStaticMarkup(<SceneLocationChip value="node_scene_1" options={options} onPatch={() => undefined} />);
  assert.ok(html.includes('data-location-chip="node_scene_1"'));
  assert.ok(html.includes("雨夜天台"));
  // G7：未接 onPatchReference 时 Popover 内不渲染开关（screenplay-tab 接线后渲染）
  assert.ok(!html.includes("作为画面参考"));
});

test("dangling：节点已删 → 「已失效」chip 仍可打开清除", () => {
  const html = renderToStaticMarkup(<SceneLocationChip value="node_gone" options={options} onPatch={() => undefined} />);
  assert.ok(html.includes('data-location-chip="node_gone"'));
  assert.ok(html.includes("已失效"));
});

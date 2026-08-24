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

test("已选：显示节点标题 + 清除", () => {
  const html = renderToStaticMarkup(<SceneLocationChip value="node_scene_1" options={options} onPatch={() => undefined} />);
  assert.ok(html.includes('data-location-chip="node_scene_1"'));
  assert.ok(html.includes("雨夜天台"));
  assert.ok(html.includes('aria-label="清除地点引用"'));
});

test("dangling：节点已删 → 「已失效」仍可清", () => {
  const html = renderToStaticMarkup(<SceneLocationChip value="node_gone" options={options} onPatch={() => undefined} />);
  assert.ok(html.includes('data-location-chip="node_gone"'));
  assert.ok(html.includes("已失效"));
  assert.ok(html.includes('aria-label="清除地点引用"'));
});

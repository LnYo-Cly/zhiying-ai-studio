/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { test } from "vitest";

import { applyCanvasGridBackground } from "./canvas-viewport-utils";

// 屏幕坐标网格：background 位/尺寸随 pan/zoom 直写；样式形（dot/line）经
// data-canvas-grid 分派（jsdom 不渲染，断言写的是 style 字符串本身）。

test("applyCanvasGridBackground writes position and size tracking pan/zoom", () => {
  const el = document.createElement("div");
  el.dataset.canvasGrid = "dot";
  applyCanvasGridBackground(el, { x: 12, y: -8 }, 2);
  assert.equal(el.style.backgroundPosition, "12px -8px");
  assert.equal(el.style.backgroundSize, "32px 32px"); // 16 * 2
  assert.match(el.style.backgroundImage, /radial-gradient/);
});

test("applyCanvasGridBackground dot radius tracks zoom with floor", () => {
  const el = document.createElement("div");
  el.dataset.canvasGrid = "dot";
  applyCanvasGridBackground(el, { x: 0, y: 0 }, 1.5);
  assert.match(el.style.backgroundImage, /circle 0\.75px/); // 0.5 * 1.5
  applyCanvasGridBackground(el, { x: 0, y: 0 }, 0.2);
  assert.match(el.style.backgroundImage, /circle 0\.4px/); // clamp floor
  assert.equal(el.style.backgroundSize, "16px 16px"); // size 不低于基准格
});

test("applyCanvasGridBackground line style emits two linear-gradients", () => {
  const el = document.createElement("div");
  el.dataset.canvasGrid = "line";
  applyCanvasGridBackground(el, { x: 0, y: 0 }, 1);
  assert.match(el.style.backgroundImage, /linear-gradient.*linear-gradient/);
});

test("applyCanvasGridBackground tolerates null ref", () => {
  applyCanvasGridBackground(null, { x: 1, y: 2 }, 0.5);
});

/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { test } from "vitest";

import { applyCanvasPatternAttributes } from "./canvas-viewport-utils";

const SVG_NS = "http://www.w3.org/2000/svg";

// 画布外观-网格样式：pattern 尺寸/位移对所有样式一致；子元素按 tagName 分派
// （jsdom 不保证 SVGCircleElement/SVGPathElement 构造器，断言走 tagName 分支本身）。

test("applyCanvasPatternAttributes writes pattern size and pan transform", () => {
  const pattern = document.createElementNS(SVG_NS, "pattern");
  applyCanvasPatternAttributes(pattern, null, { x: 12, y: -8 }, 2);
  assert.equal(pattern.getAttribute("width"), "32"); // 16 * 2
  assert.equal(pattern.getAttribute("height"), "32");
  assert.equal(pattern.getAttribute("patternTransform"), "translate(12 -8)");
});

test("applyCanvasPatternAttributes circle: dot tracks zoom", () => {
  const circle = document.createElementNS(SVG_NS, "circle");
  applyCanvasPatternAttributes(null, circle, { x: 0, y: 0 }, 1.5);
  assert.equal(circle.getAttribute("cx"), "0.75"); // 0.5 * 1.5
  assert.equal(circle.getAttribute("cy"), "0.75");
  assert.equal(circle.getAttribute("r"), "0.75");
});

test("applyCanvasPatternAttributes path: line grid tracks zoom tile", () => {
  const path = document.createElementNS(SVG_NS, "path");
  applyCanvasPatternAttributes(null, path, { x: 0, y: 0 }, 2);
  assert.equal(path.getAttribute("d"), "M 32 0 L 0 0 0 32");
  assert.equal(path.getAttribute("stroke-width"), "1");
});

test("applyCanvasPatternAttributes tolerates null refs", () => {
  applyCanvasPatternAttributes(null, null, { x: 1, y: 2 }, 0.5);
});

import assert from "node:assert/strict";
import { test } from "vitest";

import { outpaintLayout, outpaintRatio } from "./outpaint-compose";

test("expand-4：四向外扩各 25%，居中", () => {
  assert.deepEqual(outpaintLayout(1000, 1000, "expand-4"), {
    target: { width: 1500, height: 1500 },
    sourceRect: { x: 250, y: 250, w: 1000, h: 1000 },
  });
});

test("expand-4：奇数尺寸上取整到偶数", () => {
  const layout = outpaintLayout(811, 1081, "expand-4");
  assert.equal(layout.target.width, 1218);
  assert.equal(layout.target.height, 1622);
  assert.deepEqual(layout.sourceRect, { x: 203, y: 270, w: 811, h: 1081 });
});

test("16:9：方图 contain 居中到横画布", () => {
  const layout = outpaintLayout(1000, 1000, "16:9");
  assert.deepEqual(layout.target, { width: 1778, height: 1000 });
  assert.deepEqual(layout.sourceRect, { x: 389, y: 0, w: 1000, h: 1000 });
});

test("9:16：横图 contain 居中到竖画布", () => {
  const layout = outpaintLayout(1920, 1080, "9:16");
  assert.deepEqual(layout.target, { width: 1920, height: 3414 });
  assert.deepEqual(layout.sourceRect, { x: 0, y: 1167, w: 1920, h: 1080 });
});

test("1:1 与 21:9：源图始终完整 contain", () => {
  assert.deepEqual(outpaintLayout(1920, 1080, "1:1").sourceRect, { x: 0, y: 420, w: 1920, h: 1080 });
  const wide = outpaintLayout(1000, 1000, "21:9");
  assert.deepEqual(wide.target, { width: 2334, height: 1000 });
  assert.deepEqual(wide.sourceRect, { x: 667, y: 0, w: 1000, h: 1000 });
});

test("outpaintRatio：比例模式原样，expand-4 取最接近档", () => {
  assert.equal(outpaintRatio("16:9", { width: 1778, height: 1000 }), "16:9");
  assert.equal(outpaintRatio("21:9", { width: 2334, height: 1000 }), "21:9");
  assert.equal(outpaintRatio("expand-4", { width: 1500, height: 1500 }), "1:1");
  assert.equal(outpaintRatio("expand-4", { width: 1218, height: 1622 }), "3:4");
});

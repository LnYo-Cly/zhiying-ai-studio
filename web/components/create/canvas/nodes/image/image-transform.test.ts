// 本地变换纯函数：裁剪归一化、宫格切分、尺寸、调色像素矩阵、全景视角映射。
import { describe, expect, test } from "vitest";
import {
  applyColorgrade,
  colorgradeCssFilter,
  COLORGRADE_DEFAULTS,
  cropRectPixels,
  gridTileRects,
  isNeutralColorgrade,
  normalizeColorgradeParams,
  normalizeCropRect,
  panoramaDragDelta,
  panoramaVisibleRegion,
  regionToPixelSlices,
  resizeDims,
} from "./image-transform";

describe("normalizeCropRect", () => {
  test("反向拖拽框翻正并夹进 0..1", () => {
    expect(normalizeCropRect({ x: 0.8, y: 0.6, w: -0.4, h: -0.3 })).toEqual({ x: 0.4, y: 0.3, w: 0.4, h: 0.3 });
  });
  test("越界部分被裁掉", () => {
    const rect = normalizeCropRect({ x: 0.9, y: -0.2, w: 0.5, h: 0.5 })!;
    expect(rect.x).toBe(0.9);
    expect(rect.y).toBe(0);
    expect(rect.w).toBeCloseTo(0.1);
    expect(rect.h).toBeCloseTo(0.3);
  });
  test("误触小框（<1%）返回 null", () => {
    expect(normalizeCropRect({ x: 0.5, y: 0.5, w: 0.005, h: 0.005 })).toBeNull();
  });
});

describe("gridTileRects", () => {
  test("3×3 整除：九宫格等分", () => {
    const tiles = gridTileRects(3, 3, 900, 600);
    expect(tiles).toHaveLength(9);
    expect(tiles[0]).toEqual({ x: 0, y: 0, w: 300, h: 200 });
    expect(tiles[8]).toEqual({ x: 600, y: 400, w: 300, h: 200 });
  });
  test("不整除：余数像素并入最后一列/行", () => {
    const tiles = gridTileRects(3, 1, 1000, 100);
    expect(tiles.map((t) => t.w)).toEqual([333, 333, 334]);
    expect(tiles[2].x).toBe(666);
  });
  test("非法输入收敛为 1", () => {
    const tiles = gridTileRects(0, 2, 100, 100);
    expect(tiles).toHaveLength(2);
  });
});

describe("resizeDims", () => {
  test("scale 优先", () => {
    expect(resizeDims(1000, 500, { scale: 0.5, width: 100 })).toEqual({ width: 500, height: 250 });
  });
  test("单边按比例", () => {
    expect(resizeDims(1000, 500, { width: 400 })).toEqual({ width: 400, height: 200 });
    expect(resizeDims(1000, 500, { height: 250 })).toEqual({ width: 500, height: 250 });
  });
  test("双给拉伸；空参原尺寸", () => {
    expect(resizeDims(1000, 500, { width: 300, height: 300 })).toEqual({ width: 300, height: 300 });
    expect(resizeDims(1000, 500, {})).toEqual({ width: 1000, height: 500 });
  });
});

describe("applyColorgrade", () => {
  const px = (r: number, g: number, b: number, a = 255) => new Uint8ClampedArray([r, g, b, a]);

  test("中性参数逐像素恒等", () => {
    const data = px(120, 80, 200);
    applyColorgrade(data, COLORGRADE_DEFAULTS);
    expect(Array.from(data)).toEqual([120, 80, 200, 255]);
  });
  test("亮度 +100 → 白；alpha 不动", () => {
    const data = px(120, 80, 200, 128);
    applyColorgrade(data, { ...COLORGRADE_DEFAULTS, brightness: 100 });
    expect(data[3]).toBe(128);
    expect(data[0]).toBe(240);
  });
  test("饱和 -100 → Rec.709 灰度", () => {
    const data = px(255, 0, 0);
    applyColorgrade(data, { ...COLORGRADE_DEFAULTS, saturation: -100 });
    const luma = 0.2126 * 255;
    expect(data[0]).toBeCloseTo(luma, 0);
    expect(data[0]).toBe(data[1]);
    expect(data[1]).toBe(data[2]);
  });
  test("色相 180°：红 → 青偏移（W3C hueRotate 矩阵，r≈0 g≈153 b≈153）", () => {
    const data = px(255, 0, 0);
    applyColorgrade(data, { ...COLORGRADE_DEFAULTS, hue: 180 });
    expect(data[0]).toBeLessThan(10);
    expect(data[1]).toBeGreaterThan(120);
    expect(data[2]).toBeGreaterThan(120);
  });
  test("对比：绕 128 中点拉伸", () => {
    const data = px(178, 78, 78);
    applyColorgrade(data, { ...COLORGRADE_DEFAULTS, contrast: 100 });
    expect(data[0]).toBeCloseTo(228, 0);
    expect(data[1]).toBeCloseTo(28, 0);
  });
});

describe("colorgrade params/css", () => {
  test("clamp 到合法区间", () => {
    expect(normalizeColorgradeParams({ brightness: 500, contrast: -500, saturation: 30, hue: 720 }))
      .toEqual({ brightness: 100, contrast: -100, saturation: 30, hue: 180 });
  });
  test("非数/缺省回 0；中性判定", () => {
    expect(normalizeColorgradeParams({ brightness: "x" as unknown as number })).toEqual(COLORGRADE_DEFAULTS);
    expect(isNeutralColorgrade(COLORGRADE_DEFAULTS)).toBe(true);
    expect(isNeutralColorgrade({ ...COLORGRADE_DEFAULTS, hue: 1 })).toBe(false);
  });
  test("CSS filter 串与像素矩阵同序", () => {
    expect(colorgradeCssFilter({ brightness: 10, contrast: -5, saturation: 20, hue: 30 }))
      .toBe("brightness(1.1) contrast(0.95) saturate(1.2) hue-rotate(30deg)");
  });
});

describe("panoramaVisibleRegion", () => {
  const aspect2 = 2; // 2:1 等距柱状源
  test("zoom=1 视口比图窄 → 横向窗口 + 全高", () => {
    const region = panoramaVisibleRegion({ yaw: 0.5, pitch: 0, zoom: 1 }, aspect2, 1);
    expect(region).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 });
  });
  test("yaw 跨界：x+w>1 由切片拆两段", () => {
    const region = panoramaVisibleRegion({ yaw: 0.9, pitch: 0, zoom: 1 }, aspect2, 1);
    expect(region.x + region.w).toBeGreaterThan(1);
  });
  test("yaw wrap：-0.1 → 0.9", () => {
    expect(panoramaVisibleRegion({ yaw: -0.1, pitch: 0, zoom: 1 }, aspect2, 1).x).toBeCloseTo(0.9);
  });
  test("zoom=2：视野缩半；pitch=+0.5 看到图顶", () => {
    const region = panoramaVisibleRegion({ yaw: 0, pitch: 0.5, zoom: 2 }, aspect2, 1);
    expect(region.h).toBe(0.5);
    expect(region.y).toBe(0);
  });
});

describe("panoramaDragDelta", () => {
  test("右拖 → 看左（yaw 减），步长=dx/图幅像素", () => {
    // vpH=200 zoom=1 aspect=2 → tileW=400px；dx=100 → yaw -0.25
    const next = panoramaDragDelta({ yaw: 0.5, pitch: 0, zoom: 1 }, 100, 0, 2, 200, "spherical");
    expect(next.yaw).toBeCloseTo(0.25);
  });
  test("柱面：pitch 恒 0", () => {
    const next = panoramaDragDelta({ yaw: 0, pitch: 0.2, zoom: 1 }, 0, 50, 2, 200, "cylindrical");
    expect(next.pitch).toBe(0);
  });
  test("球面 zoom=1 无纵向余量 → pitch 不变；zoom=2 下拖看向图上部", () => {
    const flat = panoramaDragDelta({ yaw: 0, pitch: 0.3, zoom: 1 }, 0, 50, 2, 200, "spherical");
    expect(flat.pitch).toBe(0.3);
    const zoomed = panoramaDragDelta({ yaw: 0, pitch: 0, zoom: 2 }, 0, 50, 2, 200, "spherical");
    expect(zoomed.pitch).toBeCloseTo(0.25); // range=200px，dy=50 → pitch +0.25
  });
});

describe("regionToPixelSlices", () => {
  test("不跨界：单段", () => {
    const slices = regionToPixelSlices({ x: 0.1, y: 0.25, w: 0.4, h: 0.5 }, 1000, 400);
    expect(slices).toEqual([{ sx: 100, sy: 100, sw: 400, sh: 200, dx: 0 }]);
  });
  test("跨界：两段拼接，第二段 dx 接上", () => {
    const slices = regionToPixelSlices({ x: 0.8, y: 0, w: 0.5, h: 1 }, 1000, 400);
    expect(slices).toHaveLength(2);
    expect(slices[0]).toEqual({ sx: 800, sy: 0, sw: 200, sh: 400, dx: 0 });
    expect(slices[1].sx).toBe(0);
    expect(slices[1].dx).toBe(200);
  });
});

describe("cropRectPixels", () => {
  test("归一化 → 像素取整，最小 1px", () => {
    expect(cropRectPixels({ x: 0.25, y: 0.5, w: 0.5, h: 0.25 }, 800, 400)).toEqual({ x: 200, y: 200, w: 400, h: 100 });
  });
});

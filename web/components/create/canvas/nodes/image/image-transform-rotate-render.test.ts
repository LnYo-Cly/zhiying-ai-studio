/** @vitest-environment jsdom */
/**
 * Y11a K1 旋转渲染层：真实 canvas 变换必须与纯函数 rotatePixel 的像素位置一致。
 * 用最小 ctx 桩记录 translate/rotate/drawImage，不依赖 node-canvas。
 */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { rotatePixel } from "./image-transform";
import { renderRotateBlob } from "./image-transform-render";

type Transform = { tx: number; ty: number; angle: number; drawArgs: number[] };
let recorded: Transform;
let canvases: HTMLCanvasElement[] = [];

const originalGetContext = HTMLCanvasElement.prototype.getContext;
const originalToBlob = HTMLCanvasElement.prototype.toBlob;
const originalCreateElement = document.createElement.bind(document);

beforeEach(() => {
  recorded = { tx: 0, ty: 0, angle: 0, drawArgs: [] };
  canvases = [];
  Object.assign(document, {
    createElement: (tag: string) => {
      const el = originalCreateElement(tag) as HTMLElement;
      if (tag === "canvas") canvases.push(el as HTMLCanvasElement);
      return el;
    },
  });
  Object.assign(HTMLCanvasElement.prototype, {
    getContext: vi.fn(() => ({
      save: () => {},
      restore: () => {},
      translate: (x: number, y: number) => { recorded.tx = x; recorded.ty = y; },
      rotate: (angle: number) => { recorded.angle = angle; },
      drawImage: (...args: unknown[]) => { recorded.drawArgs = args.slice(1) as number[]; },
    })),
    toBlob: (cb: (blob: Blob) => void) => cb(new Blob(["png"], { type: "image/png" })),
  });
});

afterEach(() => {
  document.createElement = originalCreateElement;
  HTMLCanvasElement.prototype.getContext = originalGetContext;
  HTMLCanvasElement.prototype.toBlob = originalToBlob;
});

/** 把 ctx 的变换作用到源图四角，验证绘制出的目标四角与 rotatePixel 一致。 */
function corners(w: number, h: number) {
  const { tx, ty, angle } = recorded;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const map = (x: number, y: number) => ({ x: tx + x * cos - y * sin, y: ty + x * sin + y * cos });
  const outW = h;
  const outH = w;
  const quad = [map(0, 0), map(w, 0), map(0, h), map(w, h)];
  return { quad, outW, outH };
}

/** 角点 (cx,cy) 相邻的内部像素索引：向右/向下取整后减 1，最小夹到 0。 */
function cornerPixel(cx: number, cy: number) {
  return { x: Math.max(0, Math.ceil(cx) - 1), y: Math.max(0, Math.ceil(cy) - 1) };
}

test("右转 canvas 变换：目标画布 H×W，源左上像素落到 (H-1, 0)", async () => {
  const image = { naturalWidth: 400, naturalHeight: 200 } as HTMLImageElement;
  const blob = await renderRotateBlob(image, "right");
  expect(blob).toBeInstanceOf(Blob);
  expect(recorded.angle).toBeCloseTo(Math.PI / 2);
  expect(canvases[0]?.width).toBe(200);
  expect(canvases[0]?.height).toBe(400);

  const { quad, outW, outH } = corners(400, 200);
  // 绘制四角恰好铺满目标画布 [0,H]×[0,W]。
  expect(Math.min(...quad.map((p) => p.x))).toBeCloseTo(0);
  expect(Math.max(...quad.map((p) => p.x))).toBeCloseTo(outW);
  expect(Math.min(...quad.map((p) => p.y))).toBeCloseTo(0);
  expect(Math.max(...quad.map((p) => p.y))).toBeCloseTo(outH);
  // 源像素 (0,0) 占据 [0,1]×[0,1]，变换后落在输出像素 (H-1,0)。
  const mapped = quad[0]!; // 源 (0,0) → 右上
  expect(cornerPixel(mapped.x, mapped.y)).toEqual(rotatePixel(0, 0, 400, 200, "right"));
  expect(recorded.drawArgs).toEqual([0, 0, 400, 200]);
});

test("左转 canvas 变换：目标画布 H×W，源左上像素落到 (0, W-1)", async () => {
  const image = { naturalWidth: 400, naturalHeight: 200 } as HTMLImageElement;
  await renderRotateBlob(image, "left");
  expect(recorded.angle).toBeCloseTo(-Math.PI / 2);
  const { quad, outW, outH } = corners(400, 200);
  expect(Math.min(...quad.map((p) => p.x))).toBeCloseTo(0);
  expect(Math.max(...quad.map((p) => p.x))).toBeCloseTo(outW);
  expect(Math.min(...quad.map((p) => p.y))).toBeCloseTo(0);
  expect(Math.max(...quad.map((p) => p.y))).toBeCloseTo(outH);
  const mapped = quad[0]!;
  expect(cornerPixel(mapped.x, mapped.y)).toEqual(rotatePixel(0, 0, 400, 200, "left"));
});

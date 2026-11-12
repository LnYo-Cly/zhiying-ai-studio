/**
 * 图片本地变换纯函数：裁剪/宫格/尺寸/调色像素矩阵/全景视角映射。
 * 全部无 DOM 依赖，可单测；canvas 渲染包装在 image-transform-render.ts。
 * 调色像素矩阵与 CSS filter 语义逐项对位（brightness/contrast/saturate/hue-rotate），
 * 保证「预览即输出」：滑杆预览与写入下游的调色图走同一算法。
 */

export type NormalizedRect = { x: number; y: number; w: number; h: number };
export type PixelRect = { x: number; y: number; w: number; h: number };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** 归一化裁剪框：把任意拖拽框（可越界、负宽高）收敛为 0..1 的正矩形。 */
export function normalizeCropRect(rect: NormalizedRect): NormalizedRect | null {
  const x1 = clamp01(Math.min(rect.x, rect.x + rect.w));
  const y1 = clamp01(Math.min(rect.y, rect.y + rect.h));
  const x2 = clamp01(Math.max(rect.x, rect.x + rect.w));
  const y2 = clamp01(Math.max(rect.y, rect.y + rect.h));
  const w = x2 - x1;
  const h = y2 - y1;
  // 小于 ~1% 的框视为误触
  if (w < 0.01 || h < 0.01) return null;
  return { x: x1, y: y1, w, h };
}

export function cropRectPixels(rect: NormalizedRect, width: number, height: number): PixelRect {
  const x = Math.round(rect.x * width);
  const y = Math.round(rect.y * height);
  return {
    x,
    y,
    w: Math.max(1, Math.round(rect.w * width)),
    h: Math.max(1, Math.round(rect.h * height)),
  };
}

/**
 * 宫格切分：cols×rows 等分，余数像素并给最后一列/行（与 PIL 切图同语义）。
 * 返回按行优先的 tiles，每个 tile 是源图像素矩形。
 */
export function gridTileRects(cols: number, rows: number, width: number, height: number): PixelRect[] {
  const safeCols = Math.max(1, Math.floor(cols));
  const safeRows = Math.max(1, Math.floor(rows));
  const tileW = Math.floor(width / safeCols);
  const tileH = Math.floor(height / safeRows);
  const tiles: PixelRect[] = [];
  for (let row = 0; row < safeRows; row += 1) {
    for (let col = 0; col < safeCols; col += 1) {
      const isLastCol = col === safeCols - 1;
      const isLastRow = row === safeRows - 1;
      tiles.push({
        x: col * tileW,
        y: row * tileH,
        w: isLastCol ? width - col * tileW : tileW,
        h: isLastRow ? height - row * tileH : tileH,
      });
    }
  }
  return tiles.filter((tile) => tile.w > 0 && tile.h > 0);
}

/** 尺寸调整：scale 优先；单边给定按比例；双给定拉伸；都不给返回原尺寸。 */
export function resizeDims(
  width: number,
  height: number,
  target: { scale?: number; width?: number; height?: number },
): { width: number; height: number } {
  if (target.scale && target.scale > 0) {
    return { width: Math.max(1, Math.round(width * target.scale)), height: Math.max(1, Math.round(height * target.scale)) };
  }
  if (target.width && target.height) {
    return { width: Math.max(1, Math.round(target.width)), height: Math.max(1, Math.round(target.height)) };
  }
  if (target.width) {
    return { width: Math.max(1, Math.round(target.width)), height: Math.max(1, Math.round((height * target.width) / width)) };
  }
  if (target.height) {
    return { width: Math.max(1, Math.round((width * target.height) / height)), height: Math.max(1, Math.round(target.height)) };
  }
  return { width, height };
}

// ---- 调色 ----

export type ColorgradeParams = {
  /** -100..100，0 = 原图 */
  brightness: number;
  contrast: number;
  saturation: number;
  /** -180..180，度 */
  hue: number;
};

export const COLORGRADE_DEFAULTS: ColorgradeParams = { brightness: 0, contrast: 0, saturation: 0, hue: 0 };

export function normalizeColorgradeParams(input: Partial<ColorgradeParams> | null | undefined): ColorgradeParams {
  const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0);
  return {
    brightness: num(input?.brightness, -100, 100),
    contrast: num(input?.contrast, -100, 100),
    saturation: num(input?.saturation, -100, 100),
    hue: num(input?.hue, -180, 180),
  };
}

export function isNeutralColorgrade(params: ColorgradeParams): boolean {
  return params.brightness === 0 && params.contrast === 0 && params.saturation === 0 && params.hue === 0;
}

/** 与 CSS filter 同序同义：brightness → contrast → saturate → hue-rotate。 */
export function colorgradeCssFilter(params: ColorgradeParams): string {
  const p = normalizeColorgradeParams(params);
  return `brightness(${1 + p.brightness / 100}) contrast(${1 + p.contrast / 100}) saturate(${1 + p.saturation / 100}) hue-rotate(${p.hue}deg)`;
}

/**
 * 像素级调色，逐通道与 CSS filter 等价：
 * brightness 线性缩放；contrast 绕中点斜率；saturate 按 Rec.709 luma 混合；
 * hue-rotate 用 W3C feColorMatrix hueRotate 标准矩阵。
 * 直接改 data（Uint8ClampedArray 语义），输入长度 = width*height*4。
 */
export function applyColorgrade(data: Uint8ClampedArray, params: ColorgradeParams): void {
  const p = normalizeColorgradeParams(params);
  const bright = 1 + p.brightness / 100;
  const contrast = 1 + p.contrast / 100;
  const sat = 1 + p.saturation / 100;
  const rad = (p.hue * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i] * bright;
    let g = data[i + 1] * bright;
    let b = data[i + 2] * bright;
    r = (r - 128) * contrast + 128;
    g = (g - 128) * contrast + 128;
    b = (b - 128) * contrast + 128;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = luma + (r - luma) * sat;
    g = luma + (g - luma) * sat;
    b = luma + (b - luma) * sat;
    const hr = r * (0.299 + 0.701 * cos + 0.168 * sin) + g * (0.587 - 0.587 * cos + 0.33 * sin) + b * (0.114 - 0.114 * cos - 0.292 * sin);
    const hg = r * (0.299 - 0.299 * cos - 0.328 * sin) + g * (0.587 + 0.413 * cos + 0.035 * sin) + b * (0.114 - 0.114 * cos + 0.292 * sin);
    const hb = r * (0.299 - 0.3 * cos + 1.25 * sin) + g * (0.587 - 0.588 * cos - 1.05 * sin) + b * (0.114 + 0.886 * cos - 0.203 * sin);
    data[i] = hr;
    data[i + 1] = hg;
    data[i + 2] = hb;
  }
}

// ---- 全景视角 ----

export type PanoramaProjection = "spherical" | "cylindrical";

export type PanoramaView = {
  /** 0..1，绕图一周回到同位；0 起点居图左缘，0.5 居中 */
  yaw: number;
  /** -0.5..0.5，+ 看图像上部；cylindrical 恒 0 */
  pitch: number;
  /** 缩放倍率，>=0.3；1 = 图高贴满视口 */
  zoom: number;
};

export const PANORAMA_DEFAULT_VIEW: PanoramaView = { yaw: 0, pitch: 0, zoom: 1 };

/**
 * 视角→视口内可见的源图区域（0..1 分数）。
 * 渲染约定：图高 = 视口高 × zoom，图宽按比例展开，横向 wrap。
 * 返回 x+w 可 >1（跨界部分由调用方第二段补画）。
 */
export function panoramaVisibleRegion(view: PanoramaView, imageAspect: number, viewportAspect: number): NormalizedRect {
  const zoom = Math.max(0.3, view.zoom);
  const wFrac = Math.min(1, Math.max(0.01, viewportAspect) / (zoom * Math.max(0.01, imageAspect)));
  const hFrac = Math.min(1, 1 / zoom);
  const pitch = view.pitch === 0 ? 0 : Math.max(-0.5, Math.min(0.5, view.pitch));
  const yMax = Math.max(0, 1 - hFrac);
  const y = Math.min(yMax, Math.max(0, (0.5 - pitch) * yMax));
  const yaw = ((view.yaw % 1) + 1) % 1;
  return { x: yaw, y, w: wFrac, h: hFrac };
}

/**
 * 视角→DOM 轨道位移：轨道为同图横向 3 份平铺（首尾相接实现 wrap），
 * 返回值是相对「单份图幅」的平移分数（translatePx = frac × tileSize）。
 */
export function panoramaTrackOffset(view: PanoramaView, imageAspect: number, viewportAspect: number): { x: number; y: number } {
  const region = panoramaVisibleRegion(view, imageAspect, viewportAspect);
  return { x: -(1 + region.x), y: -region.y };
}

/** 拖拽增量→视角增量：dx/dy 为视口像素；内容跟随指针（抓取式），yaw wrap、pitch 收敛。 */
export function panoramaDragDelta(
  view: PanoramaView,
  dx: number,
  dy: number,
  imageAspect: number,
  viewportHeight: number,
  projection: PanoramaProjection,
): PanoramaView {
  const zoom = Math.max(0.3, view.zoom);
  const tileW = viewportHeight * zoom * Math.max(0.01, imageAspect);
  const yaw = tileW > 0 ? view.yaw - dx / tileW : view.yaw;
  if (projection === "cylindrical") return { yaw, pitch: 0, zoom };
  const scaledH = viewportHeight * zoom;
  const range = Math.max(0, scaledH - viewportHeight);
  if (range <= 0) return { yaw, pitch: view.pitch, zoom };
  // pitch +0.5 看到图顶：offsetY=(0.5-pitch)*range，dy>0 内容下移→看向图上部。
  const offset = (0.5 - view.pitch) * range - dy;
  const pitch = Math.max(-0.5, Math.min(0.5, 0.5 - Math.min(range, Math.max(0, offset)) / range));
  return { yaw, pitch, zoom };
}

// ---- 旋转 90° ----

export type RotateDirection = "left" | "right";

/** 旋转后画布尺寸：宽高互换（左右转同为 90°）。 */
export function rotateDims(width: number, height: number): { width: number; height: number } {
  return { width: height, height: width };
}

/**
 * 源像素 (x,y) → 旋转后像素位置（无缩放、无插值，逐像素搬运的逆映射）。
 * 右转（顺时针）：源左上落到输出右上；左转（逆时针）：源左上落到输出左下。
 * 两者互逆：left(rotatePixel(right(x,y))) = (x,y)。
 */
export function rotatePixel(
  x: number,
  y: number,
  width: number,
  height: number,
  direction: RotateDirection,
): { x: number; y: number } {
  return direction === "right"
    ? { x: height - 1 - y, y: x }
    : { x: y, y: width - 1 - x };
}

/** 归一化区域→源图像素分段（处理 x+w>1 的 wrap，最多两段）。 */
export function regionToPixelSlices(region: NormalizedRect, width: number, height: number): { sx: number; sy: number; sw: number; sh: number; dx: number }[] {
  const x = ((region.x % 1) + 1) % 1;
  const w = Math.min(1, Math.max(0, region.w));
  const sy = Math.round(region.y * height);
  const sh = Math.max(1, Math.round(region.h * height));
  const first = Math.min(w, 1 - x);
  const slices = [{ sx: Math.round(x * width), sy, sw: Math.max(1, Math.round(first * width)), sh, dx: 0 }];
  if (w - first > 0.0001) {
    slices.push({ sx: 0, sy, sw: Math.max(1, Math.round((w - first) * width)), sh, dx: slices[0].sw });
  }
  return slices;
}

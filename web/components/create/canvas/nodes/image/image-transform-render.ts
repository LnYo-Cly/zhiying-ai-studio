/**
 * 图片本地变换的 canvas 执行层：纯算法在 image-transform.ts，这里只做
 * DOM/canvas 包装。所有产出都是真实像素（blob），不是预览替身。
 */
import { loadImage } from "@/lib/zhiying/outpaint-compose";
import {
  applyColorgrade,
  cropRectPixels,
  gridTileRects,
  normalizeColorgradeParams,
  normalizeCropRect,
  panoramaVisibleRegion,
  regionToPixelSlices,
  resizeDims,
  rotateDims,
  type ColorgradeParams,
  type NormalizedRect,
  type PanoramaProjection,
  type PanoramaView,
  type RotateDirection,
} from "./image-transform";

export { loadImage };

export function canvasToBlob(canvas: HTMLCanvasElement, type = "image/png", quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("canvas 导出失败"))), type, quality);
  });
}

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas 2d 不可用");
  return { canvas, ctx };
}

export async function renderCropBlob(image: HTMLImageElement, rect: NormalizedRect): Promise<Blob> {
  const normalized = normalizeCropRect(rect);
  if (!normalized) throw new Error("裁剪区域过小");
  const crop = cropRectPixels(normalized, image.naturalWidth, image.naturalHeight);
  const { canvas, ctx } = makeCanvas(crop.w, crop.h);
  ctx.drawImage(image, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
  return canvasToBlob(canvas);
}

export async function renderResizeBlob(
  image: HTMLImageElement,
  target: { scale?: number; width?: number; height?: number },
): Promise<Blob> {
  const dims = resizeDims(image.naturalWidth, image.naturalHeight, target);
  const { canvas, ctx } = makeCanvas(dims.width, dims.height);
  ctx.drawImage(image, 0, 0, dims.width, dims.height);
  return canvasToBlob(canvas);
}

/** 旋转 90°：宽高互换后 ctx 变换搬运真实像素（右转顺时针 / 左转逆时针）。 */
export async function renderRotateBlob(image: HTMLImageElement, direction: RotateDirection): Promise<Blob> {
  const w = image.naturalWidth;
  const h = image.naturalHeight;
  const dims = rotateDims(w, h);
  const { canvas, ctx } = makeCanvas(dims.width, dims.height);
  ctx.save();
  if (direction === "right") {
    ctx.translate(dims.width, 0);
    ctx.rotate(Math.PI / 2);
  } else {
    ctx.translate(0, dims.height);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.drawImage(image, 0, 0, w, h);
  ctx.restore();
  return canvasToBlob(canvas);
}

export async function renderGridTileBlobs(image: HTMLImageElement, cols: number, rows: number): Promise<Blob[]> {
  const tiles = gridTileRects(cols, rows, image.naturalWidth, image.naturalHeight);
  return Promise.all(tiles.map((tile) => {
    const { canvas, ctx } = makeCanvas(tile.w, tile.h);
    ctx.drawImage(image, tile.x, tile.y, tile.w, tile.h, 0, 0, tile.w, tile.h);
    return canvasToBlob(canvas);
  }));
}

/** 笔迹（归一化坐标折线）→ 合成标注图。 */
export type AnnotateStroke = { color: string; width: number; points: { x: number; y: number }[] };

export async function renderAnnotateBlob(image: HTMLImageElement, strokes: AnnotateStroke[]): Promise<Blob> {
  const w = image.naturalWidth;
  const h = image.naturalHeight;
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.drawImage(image, 0, 0, w, h);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const stroke of strokes) {
    if (stroke.points.length < 2) continue;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = Math.max(1, stroke.width * Math.min(w, h));
    ctx.beginPath();
    stroke.points.forEach((point, index) => {
      const x = point.x * w;
      const y = point.y * h;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  return canvasToBlob(canvas);
}

/**
 * 像素级调色渲染：drawImage → getImageData → applyColorgrade → putImageData。
 * preview 走同一条路径（maxDim 降采样提速），保证预览与输出同算法。
 */
export function renderColorgradedCanvas(image: HTMLImageElement, params: ColorgradeParams, maxDim = 0): HTMLCanvasElement {
  const p = normalizeColorgradeParams(params);
  const srcW = image.naturalWidth;
  const srcH = image.naturalHeight;
  const scale = maxDim > 0 ? Math.min(1, maxDim / Math.max(srcW, srcH)) : 1;
  const { canvas, ctx } = makeCanvas(srcW * scale, srcH * scale);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  applyColorgrade(imageData.data, p);
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

export async function renderColorgradeBlob(image: HTMLImageElement, params: ColorgradeParams): Promise<Blob> {
  return canvasToBlob(renderColorgradedCanvas(image, params));
}

/**
 * 全景截图：把当前视口对应的源图区域（wrap 分段）画到离屏 canvas。
 * 输出尺寸 = 视口宽高比 × captureHeight，像素直接取源图（真实截图，非 DOM 截屏）。
 */
export async function renderPanoramaCaptureBlob(
  image: HTMLImageElement,
  view: PanoramaView,
  projection: PanoramaProjection,
  viewportAspect: number,
  captureHeight = 720,
): Promise<Blob> {
  const aspect = image.naturalWidth / Math.max(1, image.naturalHeight);
  const effective: PanoramaView = projection === "cylindrical" ? { ...view, pitch: 0 } : view;
  const region = panoramaVisibleRegion(effective, aspect, viewportAspect);
  const slices = regionToPixelSlices(region, image.naturalWidth, image.naturalHeight);
  const totalW = slices.reduce((sum, slice) => sum + slice.sw, 0);
  const outH = Math.max(1, Math.round(captureHeight));
  const outW = Math.max(1, Math.round(outH * viewportAspect));
  const { canvas, ctx } = makeCanvas(outW, outH);
  for (const slice of slices) {
    const dx = (slice.dx / totalW) * outW;
    const dw = (slice.sw / totalW) * outW;
    ctx.drawImage(image, slice.sx, slice.sy, slice.sw, slice.sh, dx, 0, dw, outH);
  }
  return canvasToBlob(canvas);
}

/** File 包装（persistCanvasMediaFile 需要 File）。 */
export function blobToPngFile(blob: Blob, name: string): File {
  return new File([blob], name, { type: "image/png" });
}

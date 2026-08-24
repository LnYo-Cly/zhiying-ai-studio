/**
 * 扩图（outpaint）纯函数：布局计算 + canvas 双产出（源图/掩码）。
 * mask 语义对齐 OpenAI edits：透明 = 待补全区（外围），不透明白 = 保留区（sourceRect）。
 * 目标尺寸上取整到偶数（视频编码友好）；图片 URL 走 /api/backend 同源代理，不设 crossOrigin（与 video-frame 一致）。
 */

export type OutpaintMode = "expand-4" | "16:9" | "9:16" | "1:1" | "21:9";

export type OutpaintLayout = {
  target: { width: number; height: number };
  sourceRect: { x: number; y: number; w: number; h: number };
};

const ASPECTS: Record<Exclude<OutpaintMode, "expand-4">, number> = {
  "16:9": 16 / 9,
  "9:16": 9 / 16,
  "1:1": 1,
  "21:9": 21 / 9,
};

/** ponytail: expand-4 的 draft ratio 取最接近档（IMAGE_RATIOS 的图片侧副本，避免 lib→components 反向依赖）。 */
const NEAREST_IMAGE_RATIOS: Array<[string, number]> = [
  ["1:1", 1], ["4:3", 4 / 3], ["3:4", 3 / 4], ["16:9", 16 / 9], ["9:16", 9 / 16],
];

const even = (n: number) => Math.max(2, Math.ceil(n / 2) * 2);

/** expand-4 四向外扩各 25%；比例模式源图 contain 居中到目标比例画布（不放大源）。 */
export function outpaintLayout(width: number, height: number, mode: OutpaintMode): OutpaintLayout {
  let canvasWidth: number;
  let canvasHeight: number;
  if (mode === "expand-4") {
    canvasWidth = width * 1.5;
    canvasHeight = height * 1.5;
  } else {
    const aspect = ASPECTS[mode];
    if (width / height > aspect) {
      canvasWidth = width;
      canvasHeight = width / aspect;
    } else {
      canvasHeight = height;
      canvasWidth = height * aspect;
    }
  }
  const target = { width: even(canvasWidth), height: even(canvasHeight) };
  return {
    target,
    sourceRect: {
      x: (target.width - width) >> 1,
      y: (target.height - height) >> 1,
      w: width,
      h: height,
    },
  };
}

/** draft ratio 参数：比例模式原样透传（21:9 视频侧常用）；expand-4 取最接近的图片比例档。 */
export function outpaintRatio(mode: OutpaintMode, target: { width: number; height: number }): string {
  if (mode !== "expand-4") return mode;
  const aspect = target.width / target.height;
  return NEAREST_IMAGE_RATIOS.reduce(
    (best, entry) => (Math.abs(entry[1] - aspect) < Math.abs(best[1] - aspect) ? entry : best),
  )[0];
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("图片加载失败（跨源或格式不支持）"));
    image.src = url;
  });
}

/** canvas 双产出：source = 目标画布贴源图（外围 alpha 0），mask = sourceRect 不透明白、外围透明。 */
export function composeOutpaint(
  image: HTMLImageElement,
  layout: OutpaintLayout,
): Promise<{ sourceBlob: Blob; maskBlob: Blob }> {
  const { target, sourceRect } = layout;
  const draw = (fill: (ctx: CanvasRenderingContext2D) => void) => new Promise<Blob>((resolve, reject) => {
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      reject(new Error("canvas 2d 不可用"));
      return;
    }
    fill(ctx);
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("canvas 导出失败"))), "image/png");
  });
  return Promise.all([
    draw((ctx) => ctx.drawImage(image, sourceRect.x, sourceRect.y, sourceRect.w, sourceRect.h)),
    draw((ctx) => {
      ctx.fillStyle = "#fff";
      ctx.fillRect(sourceRect.x, sourceRect.y, sourceRect.w, sourceRect.h);
    }),
  ]).then(([sourceBlob, maskBlob]) => ({ sourceBlob, maskBlob }));
}

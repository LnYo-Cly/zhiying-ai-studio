import type { DirectorPanorama } from "./types";

/**
 * 全景背景管线（storyai fork 移植）：
 * - 2:1 等距柱状图直通 equirectangular（scene.background 纹理映射）。
 * - 其他宽高比经画布 cover 投影到 2:1 画布，再做接缝重定位+融合+极点软化，
 *   产出 backdrop 模式的 dome 贴图。
 * 返回值是 Blob 而不是 objectURL——全景图要持久化进场景，blob: URL 刷新即死。
 */

const PANORAMA_IMAGE_EXTENSION_RE = /\.(jpe?g|png|webp)$/i;
const PANORAMA_RATIO = 2;
const PANORAMA_RATIO_TOLERANCE = 0.02;
const PANORAMA_MIN_WIDTH = 2048;
const PANORAMA_MAX_WIDTH = 4096;
const PANORAMA_SEAM_BLEND_RATIO = 0.035;
const PANORAMA_SEAM_MIN_WIDTH = 32;
const PANORAMA_SEAM_MAX_WIDTH = 192;
const PANORAMA_POLE_BLEND_RATIO = 0.16;
const PANORAMA_POLE_MIN_HEIGHT = 48;
const PANORAMA_POLE_MAX_HEIGHT = 220;
const PANORAMA_FORWARD_ALIGNMENT_DEGREES = 90;
const PANORAMA_GROUND_OPACITY_CAP = 0.1;

export const DIRECTOR_PANORAMA_YAW_MIN = -180;
export const DIRECTOR_PANORAMA_YAW_MAX = 180;
export const DIRECTOR_PANORAMA_RADIUS_MIN = 10;
export const DIRECTOR_PANORAMA_RADIUS_MAX = 200;
export const DIRECTOR_PANORAMA_DEFAULT_RADIUS = 60;

export function directorPanoramaRotationRadians(yaw: number) {
    return ((yaw + PANORAMA_FORWARD_ALIGNMENT_DEGREES) * Math.PI) / 180;
}

/** 有全景时地面压到 0.1：半透明让全景下半球透出来，不遮 backdrop 的下缘。 */
export function directorEffectiveGroundOpacity(baseOpacity: number, hasPanorama: boolean) {
    if (!hasPanorama) return baseOpacity;
    return Math.min(baseOpacity, PANORAMA_GROUND_OPACITY_CAP);
}

function isPanoramaRatio(width: number, height: number) {
    return Math.abs(width / height - PANORAMA_RATIO) <= PANORAMA_RATIO_TOLERANCE;
}

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

function roundToEven(value: number) {
    const rounded = Math.round(value);
    return rounded % 2 === 0 ? rounded : rounded + 1;
}

function getCoverPlacement(sourceWidth: number, sourceHeight: number, targetWidth: number, targetHeight: number) {
    const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
    const width = sourceWidth * scale;
    const height = sourceHeight * scale;
    return { x: (targetWidth - width) / 2, y: (targetHeight - height) / 2, width, height };
}

function getSeamBlendWidth(width: number) {
    return Math.max(PANORAMA_SEAM_MIN_WIDTH, Math.min(PANORAMA_SEAM_MAX_WIDTH, Math.round(width * PANORAMA_SEAM_BLEND_RATIO)));
}

function getPoleBlendHeight(height: number) {
    return Math.max(PANORAMA_POLE_MIN_HEIGHT, Math.min(PANORAMA_POLE_MAX_HEIGHT, Math.round(height * PANORAMA_POLE_BLEND_RATIO)));
}

function averageRowColor(pixels: Uint8ClampedArray, width: number, row: number) {
    let red = 0;
    let green = 0;
    let blue = 0;
    let alpha = 0;
    for (let x = 0; x < width; x += 1) {
        const index = (row * width + x) * 4;
        red += pixels[index] ?? 0;
        green += pixels[index + 1] ?? 0;
        blue += pixels[index + 2] ?? 0;
        alpha += pixels[index + 3] ?? 0;
    }
    return [Math.round(red / width), Math.round(green / width), Math.round(blue / width), Math.round(alpha / width)] as const;
}

/** 左右边缘像素向对侧均值融合：去掉 wrap 接缝处的亮度跳变。 */
export function blendPanoramaSeamPixels(pixels: Uint8ClampedArray, width: number, height: number, seamWidth: number) {
    const next = new Uint8ClampedArray(pixels);
    const maxDistance = Math.max(1, seamWidth - 1);
    for (let y = 0; y < height; y += 1) {
        for (let distance = 0; distance < seamWidth; distance += 1) {
            const leftIndex = (y * width + distance) * 4;
            const rightIndex = (y * width + (width - 1 - distance)) * 4;
            const blend = distance / maxDistance;
            for (let channel = 0; channel < 4; channel += 1) {
                const left = pixels[leftIndex + channel] ?? 0;
                const right = pixels[rightIndex + channel] ?? 0;
                const averaged = Math.round((left + right) / 2);
                next[leftIndex + channel] = Math.round(averaged + (left - averaged) * blend);
                next[rightIndex + channel] = Math.round(averaged + (right - averaged) * blend);
            }
        }
    }
    return next;
}

/** 顶/底极区向参考行均色收敛：去掉投影画布在极点处的汇聚撕裂。 */
export function softenPanoramaPolePixels(pixels: Uint8ClampedArray, width: number, height: number, poleBlendHeight: number) {
    const next = new Uint8ClampedArray(pixels);
    const topReferenceRow = Math.min(height - 1, poleBlendHeight);
    const bottomReferenceRow = Math.max(0, height - 1 - poleBlendHeight);
    const topPoleColor = averageRowColor(pixels, width, topReferenceRow);
    const bottomPoleColor = averageRowColor(pixels, width, bottomReferenceRow);
    const maxDistance = Math.max(1, poleBlendHeight - 1);
    for (let y = 0; y < poleBlendHeight; y += 1) {
        const blend = Math.pow(y / maxDistance, 1.35);
        for (let x = 0; x < width; x += 1) {
            const topIndex = (y * width + x) * 4;
            const bottomIndex = ((height - 1 - y) * width + x) * 4;
            for (let channel = 0; channel < 4; channel += 1) {
                const topOriginal = pixels[topIndex + channel] ?? 0;
                const bottomOriginal = pixels[bottomIndex + channel] ?? 0;
                next[topIndex + channel] = Math.round(topPoleColor[channel] + (topOriginal - topPoleColor[channel]) * blend);
                next[bottomIndex + channel] = Math.round(bottomPoleColor[channel] + (bottomOriginal - bottomPoleColor[channel]) * blend);
            }
        }
    }
    return next;
}

function getColumnTransitionScore(pixels: Uint8ClampedArray, width: number, height: number, seamColumn: number) {
    const topGuard = Math.max(0, Math.min(height - 1, Math.round(height * 0.08)));
    const bottomGuard = Math.max(topGuard + 1, height - topGuard);
    let score = 0;
    for (let y = topGuard; y < bottomGuard; y += 1) {
        const leftIndex = (y * width + (seamColumn - 1)) * 4;
        const rightIndex = (y * width + seamColumn) * 4;
        score += Math.abs((pixels[leftIndex] ?? 0) - (pixels[rightIndex] ?? 0));
        score += Math.abs((pixels[leftIndex + 1] ?? 0) - (pixels[rightIndex + 1] ?? 0));
        score += Math.abs((pixels[leftIndex + 2] ?? 0) - (pixels[rightIndex + 2] ?? 0));
        score += Math.abs((pixels[leftIndex + 3] ?? 255) - (pixels[rightIndex + 3] ?? 255));
    }
    return score;
}

function normalizeSeamColumn(seamColumn: number, width: number) {
    if (width <= 0) return 0;
    return ((Math.round(seamColumn) % width) + width) % width;
}

/** 在图内找「左右相邻像素差异最小」的列作 wrap 接缝——把接缝挪到最不显眼的位置。 */
export function findLowestEnergySeamColumn(pixels: Uint8ClampedArray, width: number, height: number) {
    if (width <= 1) return 0;
    let bestColumn = 1;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let seamColumn = 1; seamColumn < width; seamColumn += 1) {
        const score = getColumnTransitionScore(pixels, width, height, seamColumn);
        if (score < bestScore) {
            bestScore = score;
            bestColumn = seamColumn;
        }
    }
    return bestColumn;
}

/** 把画面按 seamColumn 水平滚动：接缝落到画布边缘，融合只对边缘列生效。 */
export function relocatePanoramaSeamPixels(pixels: Uint8ClampedArray, width: number, height: number, seamColumn = findLowestEnergySeamColumn(pixels, width, height)) {
    const normalizedSeam = normalizeSeamColumn(seamColumn, width);
    if (normalizedSeam === 0) return new Uint8ClampedArray(pixels);
    const next = new Uint8ClampedArray(pixels.length);
    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const sourceX = (x + normalizedSeam) % width;
            const sourceIndex = (y * width + sourceX) * 4;
            const targetIndex = (y * width + x) * 4;
            next[targetIndex] = pixels[sourceIndex] ?? 0;
            next[targetIndex + 1] = pixels[sourceIndex + 1] ?? 0;
            next[targetIndex + 2] = pixels[sourceIndex + 2] ?? 0;
            next[targetIndex + 3] = pixels[sourceIndex + 3] ?? 255;
        }
    }
    return next;
}

function optimizeAdaptedPanoramaProjection(context: CanvasRenderingContext2D, width: number, height: number) {
    if (typeof context.getImageData !== "function" || typeof context.putImageData !== "function") return;
    const frame = context.getImageData(0, 0, width, height);
    const seamRelocated = relocatePanoramaSeamPixels(frame.data, width, height);
    const seamSafe = blendPanoramaSeamPixels(seamRelocated, width, height, getSeamBlendWidth(width));
    const poleSafe = softenPanoramaPolePixels(seamSafe, width, height, getPoleBlendHeight(height));
    frame.data.set(poleSafe);
    context.putImageData(frame, 0, 0);
}

function createPanoramaCanvasSize(sourceWidth: number, sourceHeight: number) {
    const desiredWidth = Math.max(sourceWidth, sourceHeight * PANORAMA_RATIO, PANORAMA_MIN_WIDTH);
    const normalizedWidth = roundToEven(clamp(desiredWidth, PANORAMA_MIN_WIDTH, PANORAMA_MAX_WIDTH));
    return { width: normalizedWidth, height: normalizedWidth / PANORAMA_RATIO };
}

async function readImageSource(file: Blob): Promise<(ImageBitmap | HTMLImageElement) & { width: number; height: number }> {
    if (typeof createImageBitmap === "function") return await createImageBitmap(file);
    return await new Promise<HTMLImageElement>((resolve, reject) => {
        const probeUrl = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => { URL.revokeObjectURL(probeUrl); resolve(image); };
        image.onerror = () => { URL.revokeObjectURL(probeUrl); reject(new Error("无法读取全景图尺寸，请重新选择图片")); };
        image.src = probeUrl;
    });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement) {
    return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("全景图编码失败"))), "image/jpeg", 0.92));
}

/**
 * 读入全景图文件 → {blob, projectionMode}。
 * 2:1 图直用原文件；其他图 cover 投影到 2:1 画布+接缝/极点适配后编码 JPEG。
 */
export async function prepareDirectorPanoramaSource(file: File): Promise<{ blob: Blob; projectionMode: DirectorPanorama["projectionMode"] }> {
    const source = await readImageSource(file);
    try {
        if (isPanoramaRatio(source.width, source.height)) {
            return { blob: file, projectionMode: "equirectangular" };
        }
        const { width, height } = createPanoramaCanvasSize(source.width, source.height);
        const placement = getCoverPlacement(source.width, source.height, width, height);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("当前环境无法生成全景图，请稍后重试");
        context.fillStyle = "#06080D";
        context.fillRect(0, 0, width, height);
        context.drawImage(source, placement.x, placement.y, placement.width, placement.height);
        optimizeAdaptedPanoramaProjection(context, width, height);
        return { blob: await canvasToJpegBlob(canvas), projectionMode: "backdrop" };
    } finally {
        (source as ImageBitmap).close?.();
    }
}

/** 全景图文件入口：扩展名白名单 + 投影适配管线。 */
export async function readDirectorPanoramaFile(file: File) {
    if (!PANORAMA_IMAGE_EXTENSION_RE.test(file.name)) {
        throw new Error("当前全景图仅支持 JPG / PNG / WEBP");
    }
    const source = await prepareDirectorPanoramaSource(file);
    return { fileName: file.name, ...source };
}

export function createDirectorPanorama(url: string, fileName: string, projectionMode: DirectorPanorama["projectionMode"]): DirectorPanorama {
    return { url, fileName, projectionMode, yaw: 0, radius: DIRECTOR_PANORAMA_DEFAULT_RADIUS };
}

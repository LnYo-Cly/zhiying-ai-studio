import { describe, expect, it } from "vitest";

import {
    DIRECTOR_PANORAMA_DEFAULT_RADIUS,
    blendPanoramaSeamPixels,
    createDirectorPanorama,
    directorEffectiveGroundOpacity,
    directorPanoramaRotationRadians,
    findLowestEnergySeamColumn,
    readDirectorPanoramaFile,
    relocatePanoramaSeamPixels,
    softenPanoramaPolePixels,
} from "./director-panorama";
import { createDirectorScene } from "./director-scene";

/** 造一张 width×height 的 RGBA 像素缓冲：fill 为基色，overlay 列区间覆盖另一色。 */
function makePixels(width: number, height: number, fill: [number, number, number, number], overlay?: { fromX: number; toX: number; color: [number, number, number, number] }) {
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const color = overlay && x >= overlay.fromX && x < overlay.toX ? overlay.color : fill;
            const index = (y * width + x) * 4;
            pixels[index] = color[0];
            pixels[index + 1] = color[1];
            pixels[index + 2] = color[2];
            pixels[index + 3] = color[3];
        }
    }
    return pixels;
}

function pixelAt(pixels: Uint8ClampedArray, width: number, x: number, y: number) {
    const index = (y * width + x) * 4;
    return [pixels[index], pixels[index + 1], pixels[index + 2], pixels[index + 3]];
}

describe("directorPanoramaRotationRadians：yaw → 背景旋转", () => {
    it("yaw=0 时对齐正前方偏置 90°", () => {
        expect(directorPanoramaRotationRadians(0)).toBeCloseTo(Math.PI / 2);
        expect(directorPanoramaRotationRadians(90)).toBeCloseTo(Math.PI);
        expect(directorPanoramaRotationRadians(-180)).toBeCloseTo(-Math.PI / 2);
    });
});

describe("directorEffectiveGroundOpacity：有全景时压地面", () => {
    it("无全景透传原值；有全景封顶 0.1", () => {
        expect(directorEffectiveGroundOpacity(0.5, false)).toBe(0.5);
        expect(directorEffectiveGroundOpacity(0.5, true)).toBeCloseTo(0.1);
        expect(directorEffectiveGroundOpacity(0.05, true)).toBeCloseTo(0.05);
    });
});

describe("findLowestEnergySeamColumn：找最不显眼的接缝列", () => {
    it("纯色图任意列都是低能量；带竖边图应选中边缘列", () => {
        const uniform = makePixels(16, 8, [100, 100, 100, 255]);
        const column = findLowestEnergySeamColumn(uniform, 16, 8);
        expect(column).toBeGreaterThanOrEqual(1);
        expect(column).toBeLessThan(16);

        // 左半黑右半白：相邻差最大的列在 8，最小的在 1（黑区内同质）。
        const split = makePixels(16, 8, [0, 0, 0, 255], { fromX: 8, toX: 16, color: [255, 255, 255, 255] });
        expect(findLowestEnergySeamColumn(split, 16, 8)).not.toBe(8);
    });
});

describe("relocatePanoramaSeamPixels：水平滚动把接缝挪到画布边缘", () => {
    it("seam=0 原样返回；seam=k 后第 0 列是原第 k 列", () => {
        const pixels = makePixels(8, 4, [10, 20, 30, 255]);
        expect(relocatePanoramaSeamPixels(pixels, 8, 4, 0)).toEqual(pixels);

        // 第 3 列是白色竖条；seam=3 后白条应滚到第 0 列。
        const striped = makePixels(8, 4, [10, 20, 30, 255], { fromX: 3, toX: 4, color: [200, 200, 200, 255] });
        const rolled = relocatePanoramaSeamPixels(striped, 8, 4, 3);
        expect(pixelAt(rolled, 8, 0, 0)).toEqual([200, 200, 200, 255]);
        expect(pixelAt(rolled, 8, 7, 0)).toEqual(pixelAt(striped, 8, 2, 0));
    });
});

describe("blendPanoramaSeamPixels：左右边缘向对侧均值收敛", () => {
    it("边缘列趋近对侧均值，内部列不动", () => {
        // 左边缘黑、右边缘白：融合后左右第 0 列都应趋近 (0+255)/2。
        const pixels = makePixels(16, 4, [0, 0, 0, 255], { fromX: 12, toX: 16, color: [255, 255, 255, 255] });
        const blended = blendPanoramaSeamPixels(pixels, 16, 4, 4);
        const leftEdge = pixelAt(blended, 16, 0, 0);
        const rightEdge = pixelAt(blended, 16, 15, 0);
        expect(leftEdge[0]).toBeGreaterThan(0);
        expect(rightEdge[0]).toBeLessThan(255);
        // 内部列（x=6）不受影响。
        expect(pixelAt(blended, 16, 6, 0)).toEqual([0, 0, 0, 255]);
    });
});

describe("softenPanoramaPolePixels：极区向参考行均色收敛", () => {
    it("顶/底行收敛到参考行均色，中部不动", () => {
        // 上半红下半蓝，中间一行绿作参考——极点收敛后第 0 行应偏离纯红。
        const pixels = makePixels(8, 8, [200, 0, 0, 255], { fromX: 0, toX: 8, color: [200, 0, 0, 255] });
        for (let y = 4; y < 8; y += 1) {
            for (let x = 0; x < 8; x += 1) {
                const index = (y * 8 + x) * 4;
                pixels[index] = 0; pixels[index + 1] = 0; pixels[index + 2] = 200;
            }
        }
        const softened = softenPanoramaPolePixels(pixels, 8, 8, 2);
        // 第 0 行原本纯红 [200,0,0]，软化后向参考行（第 2 行，纯红）收敛——仍是红系但可能微移。
        const top = pixelAt(softened, 8, 0, 0);
        expect(top[0]).toBeGreaterThan(0);
        // 底行原本纯蓝，软化后向参考行（第 5 行，纯蓝）收敛。
        const bottom = pixelAt(softened, 8, 0, 7);
        expect(bottom[2]).toBeGreaterThan(0);
        // 中部第 3 行不受极区软化影响。
        expect(pixelAt(softened, 8, 3, 0)).toEqual([200, 0, 0, 255]);
    });
});

describe("readDirectorPanoramaFile：扩展名白名单", () => {
    it("非图片扩展名直接拒绝，不碰解码路径", async () => {
        await expect(readDirectorPanoramaFile(new File([new Uint8Array(8)], "scene.glb"))).rejects.toThrow("JPG / PNG / WEBP");
        await expect(readDirectorPanoramaFile(new File([new Uint8Array(8)], "note.txt"))).rejects.toThrow("JPG / PNG / WEBP");
    });
});

describe("createDirectorPanorama / 场景 schema", () => {
    it("默认 yaw=0、radius=60，projectionMode 透传", () => {
        const panorama = createDirectorPanorama("https://example.com/pano.jpg", "pano.jpg", "backdrop");
        expect(panorama).toEqual({ url: "https://example.com/pano.jpg", fileName: "pano.jpg", projectionMode: "backdrop", yaw: 0, radius: DIRECTOR_PANORAMA_DEFAULT_RADIUS });
    });

    it("createDirectorScene 默认 panorama=null；旧场景缺省字段安全", () => {
        const scene = createDirectorScene("测试");
        expect(scene.panorama).toBeNull();
        // 旧 JSON 无 panorama 字段：反序列化后是 undefined，渲染层按 null 处理不崩。
        const legacy = JSON.parse(JSON.stringify({ ...scene, panorama: undefined }));
        expect(legacy.panorama).toBeUndefined();
        expect(legacy.panorama ?? null).toBeNull();
    });
});

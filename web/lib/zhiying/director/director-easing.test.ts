import { describe, expect, it } from "vitest";

import { createDirectorScene, directorIdentityTransform, evaluateDirectorCubicBezier, interpolateDirectorCameraFov, interpolateDirectorTransform, resolveDirectorKeyframeProgress, setDirectorSceneKeyframeEasing, upsertDirectorKeyframe } from "./director-scene";
import type { DirectorKeyframeDeleteTarget } from "./types";

describe("evaluateDirectorCubicBezier：三次贝塞尔缓动", () => {
    it("线性曲线恒等；端点恒 0/1", () => {
        for (const t of [0, 0.25, 0.5, 0.75, 1]) expect(evaluateDirectorCubicBezier(t, [0, 0, 1, 1])).toBeCloseTo(t, 5);
        expect(evaluateDirectorCubicBezier(0, [0.42, 0, 0.58, 1])).toBe(0);
        expect(evaluateDirectorCubicBezier(1, [0.42, 0, 0.58, 1])).toBe(1);
    });

    it("缓入缓出在中点前减速（y<线性），出界进度被夹取", () => {
        expect(evaluateDirectorCubicBezier(0.25, [0.42, 0, 0.58, 1])).toBeLessThan(0.25);
        expect(evaluateDirectorCubicBezier(0.75, [0.42, 0, 0.58, 1])).toBeGreaterThan(0.75);
        expect(evaluateDirectorCubicBezier(-1)).toBe(0);
        expect(evaluateDirectorCubicBezier(2)).toBe(1);
    });
});

describe("resolveDirectorKeyframeProgress：custom 档走贝塞尔", () => {
    it("custom + 曲线按贝塞尔求值；custom 无曲线回落线性；其它档忽略曲线", () => {
        const curve: [number, number, number, number] = [0.42, 0, 0.58, 1];
        expect(resolveDirectorKeyframeProgress(0.25, "custom", curve)).toBeCloseTo(evaluateDirectorCubicBezier(0.25, curve), 8);
        expect(resolveDirectorKeyframeProgress(0.25, "custom")).toBe(0.25);
        expect(resolveDirectorKeyframeProgress(0.25, "linear", curve)).toBe(0.25);
        expect(resolveDirectorKeyframeProgress(0.25, "step", curve)).toBe(0);
    });
});

describe("setDirectorSceneKeyframeEasing：custom 曲线写读", () => {
    it("custom 档写入 easingCurve；切回普通档清掉曲线", () => {
        const scene = createDirectorScene();
        const camera = scene.cameras[0];
        const keyframes = upsertDirectorKeyframe([], 0, directorIdentityTransform([0, 0, 0]));
        const withCamera = { ...scene, cameras: [{ ...camera, keyframes }] };
        const target: DirectorKeyframeDeleteTarget = { track: "camera", cameraId: camera.id, keyframeId: keyframes[0].id };
        const customCurve: [number, number, number, number] = [0.42, 0, 0.58, 1];

        const custom = setDirectorSceneKeyframeEasing(withCamera, target, "custom", customCurve);
        expect(custom.cameras[0].keyframes[0].easing).toBe("custom");
        expect(custom.cameras[0].keyframes[0].easingCurve).toEqual(customCurve);

        const back = setDirectorSceneKeyframeEasing(custom, target, "linear");
        expect(back.cameras[0].keyframes[0].easingCurve).toBeUndefined();
    });
});

describe("插值消费 easingCurve 与 fov", () => {
    it("transform 插值走 custom 曲线（缓入缓出中点慢于线性）", () => {
        const keyframes = upsertDirectorKeyframe(upsertDirectorKeyframe([], 0, directorIdentityTransform([0, 0, 0])), 2, directorIdentityTransform([4, 0, 0]));
        const curve: [number, number, number, number] = [0.42, 0, 0.58, 1];
        keyframes[0].easing = "custom";
        keyframes[0].easingCurve = curve;
        const mid = interpolateDirectorTransform(directorIdentityTransform([0, 0, 0]), keyframes, 0.5);
        expect(mid.position[0]).toBeLessThan(1); // 线性中点应为 1，缓入后 <1
    });

    it("interpolateDirectorCameraFov：带 fov 的帧间插值，无 fov 帧回退基准", () => {
        const keyframes = upsertDirectorKeyframe(upsertDirectorKeyframe([], 0, directorIdentityTransform([0, 0, 0]), undefined, 30), 2, directorIdentityTransform([0, 0, 0]), undefined, 70);
        expect(interpolateDirectorCameraFov(50, keyframes, 1)).toBeCloseTo(50, 5);
        expect(interpolateDirectorCameraFov(50, [], 1)).toBe(50);
        const noFov = upsertDirectorKeyframe([], 0, directorIdentityTransform([0, 0, 0]));
        expect(interpolateDirectorCameraFov(50, noFov, 1)).toBe(50);
    });
});

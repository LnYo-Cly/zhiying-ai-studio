import { describe, expect, it } from "vitest";

import { resolveDirectorPipAnchors, resolveDirectorPipAnchorSources, resolveDirectorPipLabel, resolveDirectorPipRect } from "./director-pip";
import type { DirectorCamera, DirectorObject, DirectorShot } from "./types";

const shot: DirectorShot = { id: "s1", name: "镜头 1", cameraId: "c1", duration: 5, fps: 24, shotSize: "medium", cameraMove: "static", prompt: "" };
const camera: DirectorCamera = { id: "c1", name: "CAM_1", transform: { position: [0, 1.6, 4], rotation: [0, 0, 0], scale: [1, 1, 1] }, target: [0, 1, 0], focalLength: 35, fov: 40, aperture: 1.8, focusDistance: 4, near: 0.1, far: 200, keyframes: [] };

describe("resolveDirectorPipRect", () => {
    it("大视口：宽封顶 400，右上角 margin 12", () => {
        expect(resolveDirectorPipRect(1920, 1080)).toEqual({ x: 1508, y: 12, width: 400, height: 225 });
    });

    it("中视口：26% 宽度生效且 16:9", () => {
        const rect = resolveDirectorPipRect(800, 600);
        expect(rect).toEqual({ x: 580, y: 12, width: 208, height: 117 });
    });

    it("视口放不下最小宽度或 16:9 高度时返回 null（不画半个浮窗）", () => {
        expect(resolveDirectorPipRect(160, 100)).toBeNull();
        expect(resolveDirectorPipRect(300, 130)).toBeNull();
        expect(resolveDirectorPipRect(0, 600)).toBeNull();
        expect(resolveDirectorPipRect(Number.NaN, 600)).toBeNull();
    });
});

describe("resolveDirectorPipLabel", () => {
    it("shot+camera 齐：标题拼接、meta 含焦距/光圈/时长", () => {
        expect(resolveDirectorPipLabel(shot, camera)).toEqual({ title: "镜头 1 · CAM_1", meta: "35mm · f/1.8 · 5s" });
    });

    it("缺摄影机/镜头时降级不抛", () => {
        expect(resolveDirectorPipLabel(shot, null)).toEqual({ title: "镜头 1", meta: "5s" });
        expect(resolveDirectorPipLabel(null, null)).toEqual({ title: "无机位", meta: "" });
    });
});

const actor: DirectorObject = { id: "a1", name: "阿黎", kind: "actor", transform: { position: [1, 0, 2], rotation: [0, 0, 0], scale: [1, 1, 1] }, color: "#fff", visible: true, castShadow: true, receiveShadow: true, keyframes: [] };
const box: DirectorObject = { id: "b1", name: "箱子", kind: "primitive", primitive: "box", transform: { position: [0, 0.5, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, color: "#fff", visible: true, castShadow: true, receiveShadow: true, keyframes: [] };

describe("resolveDirectorPipAnchorSources", () => {
    it("只有可见的 actor/character 出名牌，头顶偏移随缩放", () => {
        const sources = resolveDirectorPipAnchorSources([
            actor,
            box,
            { ...actor, id: "a2", visible: false },
            { ...actor, id: "a3", kind: "primitive", primitive: "character", transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 2, 1] } },
        ]);
        expect(sources).toEqual([
            { id: "a1", name: "阿黎", position: [1, 2.05, 2] },
            { id: "a3", name: "阿黎", position: [0, 4.1, 0] },
        ]);
    });
});

describe("resolveDirectorPipAnchors", () => {
    const project = (ndc: { x: number; y: number; z: number }) => () => ndc;

    it("NDC 映射到 inset 归一化坐标（y 翻转为 DOM 向下）", () => {
        const anchors = resolveDirectorPipAnchors([{ id: "a1", name: "阿黎", position: [0, 0, 0] }], project({ x: 0.5, y: -0.5, z: 0.5 }));
        expect(anchors).toEqual([{ id: "a1", name: "阿黎", x: 0.75, y: 0.75 }]);
    });

    it("相机背后与出框锚点剔除", () => {
        const sources = [
            { id: "behind", name: "n", position: [0, 0, 0] as [number, number, number] },
            { id: "far", name: "n", position: [0, 0, 0] as [number, number, number] },
            { id: "edge", name: "n", position: [0, 0, 0] as [number, number, number] },
        ];
        const projections = [
            project({ x: 0, y: 0, z: 1.5 }),
            project({ x: 3, y: 0, z: 0.5 }),
            project({ x: 1.04, y: 0, z: 0.5 }),
        ];
        let i = 0;
        const anchors = resolveDirectorPipAnchors(sources, () => projections[i++].call(null));
        expect(anchors).toEqual([{ id: "edge", name: "n", x: 1.02, y: 0.5 }]);
    });
});

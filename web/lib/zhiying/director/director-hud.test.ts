import { describe, expect, it } from "vitest";
import { Mesh, MeshBasicMaterial, MeshStandardMaterial, Scene, SphereGeometry } from "three";

import { applyDirectorDisplayMode, DIRECTOR_DEFAULT_DISPLAY_MODE, isDirectorDisplayMode } from "./director-display-modes";
import { directorQuadPaneAt, resolveDirectorQuadPanes } from "./director-quad";
import { resolveDirectorShortcut } from "./director-shortcuts";

describe("resolveDirectorQuadPanes 窗格几何", () => {
    it("2x2 等分，奇数尺寸余数给右/下窗格", () => {
        const panes = resolveDirectorQuadPanes(801, 601);
        expect(panes.map((pane) => pane.id)).toEqual(["free", "top", "front", "right"]);
        const free = panes[0];
        const right = panes[3];
        expect(free).toMatchObject({ x: 0, y: 0, width: 400, height: 300 });
        expect(right.width).toBe(401);
        // GL 坐标从左下起算：右下窗格 glY=0，自由窗格 glY=下半区高度。
        expect(right.glY).toBe(0);
        expect(free.glY).toBe(301);
    });
    it("非法尺寸返回空数组——视口未布局就不渲染四视图", () => {
        expect(resolveDirectorQuadPanes(0, 100)).toEqual([]);
        expect(resolveDirectorQuadPanes(Number.NaN, 100)).toEqual([]);
    });
    it("命中测试按 DOM 左上原点找窗格", () => {
        const panes = resolveDirectorQuadPanes(800, 600);
        expect(directorQuadPaneAt(panes, 10, 10)?.id).toBe("free");
        expect(directorQuadPaneAt(panes, 700, 10)?.id).toBe("top");
        expect(directorQuadPaneAt(panes, 10, 500)?.id).toBe("front");
        expect(directorQuadPaneAt(panes, 700, 500)?.id).toBe("right");
        expect(directorQuadPaneAt(panes, -5, 10)).toBeNull();
        expect(directorQuadPaneAt(panes, 900, 10)).toBeNull();
    });
});

describe("applyDirectorDisplayMode", () => {
    const buildScene = () => {
        const scene = new Scene();
        const shared = new MeshStandardMaterial({ color: "#ff0000" });
        const own = new MeshBasicMaterial({ color: "#00ff00" });
        scene.add(new Mesh(new SphereGeometry(), shared));
        scene.add(new Mesh(new SphereGeometry(), shared));
        scene.add(new Mesh(new SphereGeometry(), own));
        return { scene, shared, own };
    };

    it("xray：所有材质统一半透明且不写深度，恢复后逐值还原", () => {
        const { scene, shared, own } = buildScene();
        const restore = applyDirectorDisplayMode(scene, "xray");
        for (const material of [shared, own]) {
            expect(material.transparent).toBe(true);
            expect(material.opacity).toBeCloseTo(0.35);
            expect(material.depthWrite).toBe(false);
        }
        restore();
        for (const material of [shared, own]) {
            expect(material.transparent).toBe(false);
            expect(material.opacity).toBe(1);
            expect(material.depthWrite).toBe(true);
        }
    });

    it("gray：统一灰色，共享材质只改一次且颜色可还原", () => {
        const { scene, shared, own } = buildScene();
        const restore = applyDirectorDisplayMode(scene, "gray");
        expect(shared.color.getHexString()).toBe("9aa3ab");
        expect(own.color.getHexString()).toBe("9aa3ab");
        restore();
        expect(shared.color.getHexString()).toBe("ff0000");
        expect(own.color.getHexString()).toBe("00ff00");
    });

    it("solid 不触碰任何材质", () => {
        const { scene, shared } = buildScene();
        const restore = applyDirectorDisplayMode(scene, "solid");
        expect(shared.opacity).toBe(1);
        expect(shared.color.getHexString()).toBe("ff0000");
        restore();
    });

    it("枚举守卫", () => {
        expect(isDirectorDisplayMode("xray")).toBe(true);
        expect(isDirectorDisplayMode("depth")).toBe(false);
        expect(DIRECTOR_DEFAULT_DISPLAY_MODE).toBe("solid");
    });
});

describe("HUD 快捷键解析", () => {
    it("F 聚焦、Q 释放选择、W/E/R 仍变换", () => {
        expect(resolveDirectorShortcut({ key: "f" })).toEqual({ kind: "focus" });
        expect(resolveDirectorShortcut({ key: "q" })).toEqual({ kind: "deselect" });
        expect(resolveDirectorShortcut({ key: "w" })).toEqual({ kind: "transform-mode", mode: "translate" });
        expect(resolveDirectorShortcut({ key: "e" })).toEqual({ kind: "transform-mode", mode: "rotate" });
        expect(resolveDirectorShortcut({ key: "r" })).toEqual({ kind: "transform-mode", mode: "scale" });
    });
    it("交互控件内不抢键，修饰键不串扰", () => {
        expect(resolveDirectorShortcut({ key: "f", isInteractiveTarget: true })).toBeNull();
        expect(resolveDirectorShortcut({ key: "q", ctrlKey: true })).toBeNull();
        expect(resolveDirectorShortcut({ key: "f", altKey: true })).toBeNull();
    });
});

import { describe, expect, it } from "vitest";

import { constrainDirectorCameraPosition, constrainDirectorObjectTransform, directorCollisionObstacles } from "./director-path-collision";
import { createDirectorActor, createDirectorObject, directorIdentityTransform, upsertDirectorKeyframe } from "./director-scene";
import type { DirectorObject, DirectorScene } from "./types";

const box = (position: [number, number, number], scale: [number, number, number] = [1, 1, 1]): DirectorObject => ({
    ...createDirectorObject("box", "障碍箱", position),
    transform: { position, rotation: [0, 0, 0], scale },
});

const scene = (objects: DirectorObject[], enabled = true): Pick<DirectorScene, "pathCollisionEnabled" | "objects"> => ({ pathCollisionEnabled: enabled, objects });

describe("directorCollisionObstacles：障碍白名单", () => {
    it("可见静态布景是障碍；隐藏物/演员/带轨迹对象/自身不入列", () => {
        const staticBox = box([0, 0, 0]);
        const hidden = { ...box([1, 0, 0]), visible: false };
        const actor = createDirectorActor("演员", [2, 0, 0]);
        const moving = { ...box([3, 0, 0]), keyframes: upsertDirectorKeyframe([], 0, directorIdentityTransform([3, 0, 0])) };
        const obstacles = directorCollisionObstacles([staticBox, hidden, actor, moving]);
        expect(obstacles.map((item) => item.id)).toEqual([staticBox.id]);
    });
});

describe("constrainDirectorObjectTransform：对象约束", () => {
    it("演员被 2D 推出障碍包围盒并贴地", () => {
        const obstacle = box([0, 0, 0], [2, 2, 2]); // half = 1.1，clearance 0.32
        const actor = createDirectorActor("演员", [0, 0, 0]);
        const result = constrainDirectorObjectTransform(actor, directorIdentityTransform([0.5, 3, 0]), scene([obstacle, actor]));
        expect(result.position[1]).toBe(0); // 贴地
        // 从最近的面推出：0.5 在盒内 → 推到 x = 1.1 + 0.32
        expect(result.position[0]).toBeCloseTo(1.42, 5);
        expect(result.position[2]).toBe(0);
    });

    it("heightPolicy=free 的演员不贴地；avoidCollision=false 整体豁免", () => {
        const obstacle = box([0, 0, 0], [2, 2, 2]);
        const flying = { ...createDirectorActor("飞行演员", [0, 0, 0]), persona: { heightPolicy: "free" as const } };
        const result = constrainDirectorObjectTransform(flying, directorIdentityTransform([5, 8, 5]), scene([obstacle, flying]));
        expect(result.position[1]).toBe(8);
        const immune = { ...createDirectorActor("豁免演员", [0, 0, 0]), persona: { avoidCollision: false } };
        const untouched = constrainDirectorObjectTransform(immune, directorIdentityTransform([0.5, 3, 0]), scene([obstacle, immune]));
        expect(untouched.position).toEqual([0.5, 3, 0]);
    });

    it("开关关闭时原样返回；无障碍时只贴地", () => {
        const actor = createDirectorActor("演员", [0, 0, 0]);
        const input = directorIdentityTransform([1, 2, 3]);
        expect(constrainDirectorObjectTransform(actor, input, scene([actor], false)).position).toEqual([1, 2, 3]);
        const clear = constrainDirectorObjectTransform(actor, input, scene([actor]));
        expect(clear.position).toEqual([1, 0, 3]);
    });
});

describe("constrainDirectorCameraPosition：摄影机约束", () => {
    it("不穿地：y 抬到净高", () => {
        expect(constrainDirectorCameraPosition([0, -2, 0], scene([]))[1]).toBeGreaterThan(0);
    });

    it("被 3D 推出障碍盒，且不往下推", () => {
        const obstacle = box([0, 0, 0], [2, 2, 2]); // max y = 2.4，clearance 0.18
        const result = constrainDirectorCameraPosition([0.5, 1, 0], scene([obstacle]));
        const inside = result.every((value, axis) => value > (axis === 1 ? 0 : 0 - 1.28) && value < (axis === 1 ? 2.58 : 1.28));
        expect(inside).toBe(false);
        // 最近的面是 x（距 maxX 0.6+0.18=0.78 出口）或顶面 1.4+0.18=1.58；x 出口更近。
        expect(result[0]).toBeCloseTo(1.28, 5);
    });

    it("开关关闭时原样返回", () => {
        expect(constrainDirectorCameraPosition([0, -5, 0], scene([box([0, 0, 0])], false))).toEqual([0, -5, 0]);
    });
});

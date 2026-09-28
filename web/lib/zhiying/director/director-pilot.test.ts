import { describe, expect, it } from "vitest";

import { DIRECTOR_PILOT_MAX_FOV, DIRECTOR_PILOT_MIN_FOV, getDirectorPilotFovAfterWheel, getDirectorPilotIntent, isDirectorPilotMovementCode, isEditableDirectorPilotTarget } from "./director-pilot";

describe("getDirectorPilotIntent：WASD/QE 移动意图", () => {
    it("W/D/E 正向，S/A/Q 反向，组合叠加", () => {
        expect(getDirectorPilotIntent(new Set())).toEqual({ forward: 0, strafe: 0, vertical: 0 });
        expect(getDirectorPilotIntent(new Set(["KeyW"]))).toEqual({ forward: 1, strafe: 0, vertical: 0 });
        expect(getDirectorPilotIntent(new Set(["KeyS", "KeyA", "KeyQ"]))).toEqual({ forward: -1, strafe: -1, vertical: -1 });
        expect(getDirectorPilotIntent(new Set(["KeyW", "KeyD", "KeyE"]))).toEqual({ forward: 1, strafe: 1, vertical: 1 });
    });

    it("反向同按抵消，非移动键不参与", () => {
        expect(getDirectorPilotIntent(new Set(["KeyW", "KeyS", "KeyF"]))).toEqual({ forward: 0, strafe: 0, vertical: 0 });
    });
});

describe("isDirectorPilotMovementCode / isEditableDirectorPilotTarget", () => {
    it("只认 WASD/EQ 六键", () => {
        for (const code of ["KeyW", "KeyA", "KeyS", "KeyD", "KeyE", "KeyQ"]) expect(isDirectorPilotMovementCode(code)).toBe(true);
        expect(isDirectorPilotMovementCode("KeyF")).toBe(false);
        expect(isDirectorPilotMovementCode("Space")).toBe(false);
    });

    it("node 环境无 HTMLElement 时安全返回 false", () => {
        expect(isEditableDirectorPilotTarget(null)).toBe(false);
        expect(isEditableDirectorPilotTarget({} as EventTarget)).toBe(false);
    });
});

describe("getDirectorPilotFovAfterWheel：滚轮变焦", () => {
    it("向下滚放大 fov、向上滚缩小 fov，步进封顶", () => {
        expect(getDirectorPilotFovAfterWheel(50, 100)).toBeCloseTo(50.6, 5);
        expect(getDirectorPilotFovAfterWheel(50, -100)).toBeCloseTo(49.4, 5);
        // 超大 deltaY 单次最多 0.6 步进。
        expect(getDirectorPilotFovAfterWheel(50, 100000)).toBeCloseTo(50.6, 5);
    });

    it("夹在 [10,120] 且非法 deltaY 不变", () => {
        expect(getDirectorPilotFovAfterWheel(DIRECTOR_PILOT_MIN_FOV, -100)).toBe(DIRECTOR_PILOT_MIN_FOV);
        expect(getDirectorPilotFovAfterWheel(DIRECTOR_PILOT_MAX_FOV, 100)).toBe(DIRECTOR_PILOT_MAX_FOV);
        expect(getDirectorPilotFovAfterWheel(50, Number.NaN)).toBe(50);
    });
});

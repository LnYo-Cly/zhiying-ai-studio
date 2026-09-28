import { describe, expect, it } from "vitest";

import {
    DIRECTOR_ACTOR_BASE_HEIGHT_CM,
    clampDirectorPersonaHeight,
    directorPersonaBodyWidthScale,
    directorPersonaModelScale,
    directorPersonaPostureQuaternion,
    hasDirectorPersonaValues,
} from "./director-persona";

describe("persona 体型/身高 → 模型缩放", () => {
    it("体型只改横截面，身高走 heightCm/基准换算", () => {
        expect(directorPersonaModelScale(undefined)).toEqual([1, 1, 1]);
        expect(directorPersonaBodyWidthScale("slim")).toBeCloseTo(0.85);
        expect(directorPersonaBodyWidthScale("burly")).toBeCloseTo(1.3);
        expect(directorPersonaModelScale({ bodyType: "stocky", heightCm: 140 })).toEqual([1.15, 140 / DIRECTOR_ACTOR_BASE_HEIGHT_CM, 1.15]);
    });

    it("身高夹取：缺省/非法回基准，越界夹到 [120, 220]", () => {
        expect(clampDirectorPersonaHeight(undefined)).toBe(DIRECTOR_ACTOR_BASE_HEIGHT_CM);
        expect(clampDirectorPersonaHeight(Number.NaN)).toBe(DIRECTOR_ACTOR_BASE_HEIGHT_CM);
        expect(clampDirectorPersonaHeight(80)).toBe(120);
        expect(clampDirectorPersonaHeight(300)).toBe(220);
    });
});

describe("persona 姿势微调四元数", () => {
    it("全零/空 persona 返回 null（不叠加恒等旋转）", () => {
        expect(directorPersonaPostureQuaternion(undefined)).toBeNull();
        expect(directorPersonaPostureQuaternion({ postureLean: 0, postureTurn: 0 })).toBeNull();
    });

    it("转身是绕 Y 的旋转，前倾绕 X，角度超界被夹取", () => {
        const turnOnly = directorPersonaPostureQuaternion({ postureTurn: 90 })!;
        expect(turnOnly[1]).toBeCloseTo(Math.SQRT1_2, 5);
        expect(turnOnly[3]).toBeCloseTo(Math.SQRT1_2, 5);
        const leanOnly = directorPersonaPostureQuaternion({ postureLean: 30 })!;
        expect(leanOnly[0]).not.toBe(0);
        const clamped = directorPersonaPostureQuaternion({ postureLean: 999 })!;
        expect(Math.abs(clamped[0])).toBeLessThanOrEqual(Math.sin((45 * Math.PI) / 360) + 1e-6);
    });
});

describe("hasDirectorPersonaValues", () => {
    it("空对象/全 undefined 不写入场景", () => {
        expect(hasDirectorPersonaValues(undefined)).toBe(false);
        expect(hasDirectorPersonaValues({})).toBe(false);
        expect(hasDirectorPersonaValues({ bodyType: undefined })).toBe(false);
        expect(hasDirectorPersonaValues({ heightCm: 170 })).toBe(true);
    });
});

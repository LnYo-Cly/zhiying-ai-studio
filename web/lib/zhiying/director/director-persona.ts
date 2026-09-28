import { Euler, Quaternion } from "three";

import type { DirectorPersona, DirectorPersonaBodyType, DirectorQuat } from "./types";

/** 演员模型基准身高（Xbot ≈ 1.75m），身高字段按它换算缩放。 */
export const DIRECTOR_ACTOR_BASE_HEIGHT_CM = 175;
export const DIRECTOR_PERSONA_HEIGHT_MIN_CM = 120;
export const DIRECTOR_PERSONA_HEIGHT_MAX_CM = 220;
export const DIRECTOR_PERSONA_POSTURE_MAX_DEG = 45;
export const DIRECTOR_PERSONA_TURN_MAX_DEG = 180;
export const DIRECTOR_PERSONA_SAFE_DISTANCE_MAX_M = 10;

export const DIRECTOR_PERSONA_BODY_TYPES: Array<{ value: DirectorPersonaBodyType; label: string }> = [
    { value: "slim", label: "纤细" },
    { value: "standard", label: "标准" },
    { value: "stocky", label: "敦实" },
    { value: "burly", label: "魁梧" },
];

export const DIRECTOR_PERSONA_HEIGHT_POLICIES: Array<{ value: string; label: string }> = [
    { value: "auto", label: "自动贴地" },
    { value: "grounded", label: "强制贴地" },
    { value: "free", label: "自由高度" },
];

/** 体型只改横截面宽度，不改身高——身高由 heightCm 单独承担。 */
export function directorPersonaBodyWidthScale(bodyType: DirectorPersonaBodyType | undefined): number {
    return ({ slim: 0.85, standard: 1, stocky: 1.15, burly: 1.3 } as Record<DirectorPersonaBodyType, number>)[bodyType || "standard"];
}

export function clampDirectorPersonaHeight(heightCm: number | undefined): number {
    if (heightCm === undefined || !Number.isFinite(heightCm)) return DIRECTOR_ACTOR_BASE_HEIGHT_CM;
    return Math.min(DIRECTOR_PERSONA_HEIGHT_MAX_CM, Math.max(DIRECTOR_PERSONA_HEIGHT_MIN_CM, heightCm));
}

export function clampDirectorPersonaAngle(value: number | undefined, maxDeg: number): number {
    if (value === undefined || !Number.isFinite(value)) return 0;
    return Math.min(maxDeg, Math.max(-maxDeg, value));
}

/** 演员模型组缩放：[宽度, 身高, 宽度]。 */
export function directorPersonaModelScale(persona: DirectorPersona | undefined): [number, number, number] {
    if (!persona) return [1, 1, 1];
    const width = directorPersonaBodyWidthScale(persona.bodyType);
    const height = clampDirectorPersonaHeight(persona.heightCm) / DIRECTOR_ACTOR_BASE_HEIGHT_CM;
    return [width, height, width];
}

/**
 * 姿势微调合成顺序：转身(Y)→前倾(X)→侧倾(Z)，与真人摆姿态直觉一致。
 * 产出 hips 局部四元数，渲染层左乘到既有 hips override 上。
 */
export function directorPersonaPostureQuaternion(persona: DirectorPersona | undefined): DirectorQuat | null {
    if (!persona) return null;
    const turn = clampDirectorPersonaAngle(persona.postureTurn, DIRECTOR_PERSONA_TURN_MAX_DEG);
    const lean = clampDirectorPersonaAngle(persona.postureLean, DIRECTOR_PERSONA_POSTURE_MAX_DEG);
    const tilt = clampDirectorPersonaAngle(persona.postureTilt, DIRECTOR_PERSONA_POSTURE_MAX_DEG);
    if (!turn && !lean && !tilt) return null;
    const rad = Math.PI / 180;
    return new Quaternion().setFromEuler(new Euler(lean * rad, turn * rad, tilt * rad, "YXZ")).toArray() as DirectorQuat;
}

/** persona 是否含任何非缺省值；空 persona 不写入场景对象，保持数据干净。 */
export function hasDirectorPersonaValues(persona: DirectorPersona | undefined): boolean {
    if (!persona) return false;
    return Object.values(persona).some((value) => value !== undefined);
}

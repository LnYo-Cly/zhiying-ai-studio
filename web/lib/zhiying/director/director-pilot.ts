import { MathUtils } from "three";

/**
 * FPS 掌镜（fork motion/ 移植）：pointer lock 安全封装 + WASD/QE 移动意图 + 滚轮调 fov。
 * 全部是纯函数/薄封装，控制器组件只做接线。zhiying 无视口灵敏度设置，fork 的
 * 灵敏度归一化收敛为定值常量。
 */

export const DIRECTOR_PILOT_MOVE_SPEED = 4;
export const DIRECTOR_PILOT_ORBIT_SPEED = 1.15;
export const DIRECTOR_PILOT_MOUSE_SENSITIVITY = 0.0022;
export const DIRECTOR_PILOT_MIN_FOV = 10;
export const DIRECTOR_PILOT_MAX_FOV = 120;
export const DIRECTOR_PILOT_RAYCAST_INTERVAL_MS = 80;
const PILOT_WHEEL_FOV_SENSITIVITY = 0.006;
const PILOT_WHEEL_MAX_FOV_STEP = 0.6;

type MaybeAsyncVoid = void | Promise<void>;
type PointerLockRequest = (this: HTMLElement) => MaybeAsyncVoid;
type PointerLockExit = (this: Document) => MaybeAsyncVoid;

/** requestPointerLock 各浏览器返回值形态不一（void/Promise/带 unadjustedMovement）：统一成 boolean。 */
export async function requestDirectorPointerLock(element: HTMLElement): Promise<boolean> {
    const request = element.requestPointerLock as unknown as PointerLockRequest | undefined;
    if (typeof request !== "function") return false;
    try {
        await request.call(element);
        return true;
    } catch {
        return false;
    }
}

export async function exitDirectorPointerLock(): Promise<boolean> {
    if (typeof document === "undefined") return false;
    const exit = document.exitPointerLock as unknown as PointerLockExit | undefined;
    if (typeof exit !== "function") return false;
    try {
        await exit.call(document);
        return true;
    } catch {
        return false;
    }
}

export function isDirectorPointerLockedTo(element: HTMLElement): boolean {
    return typeof document !== "undefined" && document.pointerLockElement === element;
}

export type DirectorPilotIntent = { forward: number; strafe: number; vertical: number };

const PILOT_MOVEMENT_CODES = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyE", "KeyQ"]);

export function isDirectorPilotMovementCode(code: string) {
    return PILOT_MOVEMENT_CODES.has(code);
}

export function getDirectorPilotIntent(pressedCodes: ReadonlySet<string>): DirectorPilotIntent {
    return {
        forward: Number(pressedCodes.has("KeyW")) - Number(pressedCodes.has("KeyS")),
        strafe: Number(pressedCodes.has("KeyD")) - Number(pressedCodes.has("KeyA")),
        vertical: Number(pressedCodes.has("KeyE")) - Number(pressedCodes.has("KeyQ")),
    };
}

/** 掌镜快捷键不抢输入控件里的按键（输入框/按钮/可编辑区）。 */
export function isEditableDirectorPilotTarget(target: EventTarget | null) {
    if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) return false;
    return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName);
}

/** 滚轮调 fov：步进按 sensitivity 归一、单调步长封顶，fov 夹在 [10,120]。 */
export function getDirectorPilotFovAfterWheel(currentFov: number, deltaY: number) {
    const step = MathUtils.clamp(
        (Number.isFinite(deltaY) ? deltaY : 0) * PILOT_WHEEL_FOV_SENSITIVITY,
        -PILOT_WHEEL_MAX_FOV_STEP,
        PILOT_WHEEL_MAX_FOV_STEP,
    );
    return MathUtils.clamp(currentFov + step, DIRECTOR_PILOT_MIN_FOV, DIRECTOR_PILOT_MAX_FOV);
}

/** 掌镜记录的相机快照（Enter 落关键帧的素材）。rotation 为 YXZ 序欧拉角，与关键帧 transform.rotation 同构。 */
export type DirectorPilotSnapshot = { position: [number, number, number]; rotation: [number, number, number]; target: [number, number, number]; fov: number };

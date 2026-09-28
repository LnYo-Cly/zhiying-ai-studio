import { useEffect } from "react";
import { Plane, Raycaster, Vector2, Vector3, type Camera } from "three";

import { finiteDirectorGroundPoint, type DirectorGroundPoint } from "@/lib/zhiying/director/director-placement";
import type { DirectorPathDrawMode } from "@/lib/zhiying/director/director-path-draw";
import type { DirectorVec3 } from "@/lib/zhiying/director/types";

/**
 * DOM 像素 → 世界 y=0 地面点。射线与地面平行/背离时返回 null（保留上一个合法点的调用方语义）。
 * 地面拾取与轨道画线共用这一个换算，避免两份 NDC 公式漂移。
 */
export function directorGroundPointAt(raycaster: Raycaster, groundPlane: Plane, ndc: Vector2, hit: Vector3, camera: Camera, domX: number, domY: number, width: number, height: number): DirectorGroundPoint | null {
    ndc.set((domX / Math.max(width, 1)) * 2 - 1, -(domY / Math.max(height, 1)) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectPlane(groundPlane, hit)) return null;
    return finiteDirectorGroundPoint(hit.x, hit.z);
}

/**
 * 轨道画法会话监听：只在 pathDraw 非空时挂监听。
 * 拖画=pointerdown 起按住采点、pointerup 收尾；点绘=每次 pointerdown 采一点、
 * 双击/Enter 完成、Esc 取消。采点回调是否采纳由上层（最小点距）决定。
 */
export function useDirectorPathDrawPointer(input: {
    canvasElement: HTMLCanvasElement;
    camera: Camera;
    pathDraw: { mode: DirectorPathDrawMode; points: DirectorVec3[] } | null;
    onPathDrawPoint?: (point: DirectorVec3) => void;
    onPathDrawFinish?: () => void;
    onPathDrawCancel?: () => void;
}) {
    const { canvasElement, camera, pathDraw, onPathDrawPoint, onPathDrawFinish, onPathDrawCancel } = input;
    useEffect(() => {
        if (!pathDraw || !onPathDrawPoint) return;
        const raycaster = new Raycaster();
        const groundPlane = new Plane(new Vector3(0, 1, 0), 0);
        const hit = new Vector3();
        const ndc = new Vector2();
        const sample = (event: PointerEvent) => {
            const bounds = canvasElement.getBoundingClientRect();
            if (bounds.width <= 0 || bounds.height <= 0) return;
            const point = directorGroundPointAt(raycaster, groundPlane, ndc, hit, camera, event.clientX - bounds.left, event.clientY - bounds.top, bounds.width, bounds.height);
            if (point) onPathDrawPoint([point.x, 0, point.z]);
        };
        const onPointerDown = (event: PointerEvent) => {
            if (event.button !== 0) return;
            sample(event);
        };
        const onPointerMove = (event: PointerEvent) => {
            if (pathDraw.mode !== "drag" || !(event.buttons & 1)) return;
            sample(event);
        };
        const onPointerUp = () => {
            if (pathDraw.mode === "drag") onPathDrawFinish?.();
        };
        const onDoubleClick = () => {
            if (pathDraw.mode === "click") onPathDrawFinish?.();
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onPathDrawCancel?.();
            if (event.key === "Enter" && pathDraw.mode === "click") onPathDrawFinish?.();
        };
        canvasElement.addEventListener("pointerdown", onPointerDown);
        canvasElement.addEventListener("pointermove", onPointerMove);
        canvasElement.addEventListener("pointerup", onPointerUp);
        canvasElement.addEventListener("dblclick", onDoubleClick);
        window.addEventListener("keydown", onKeyDown);
        return () => {
            canvasElement.removeEventListener("pointerdown", onPointerDown);
            canvasElement.removeEventListener("pointermove", onPointerMove);
            canvasElement.removeEventListener("pointerup", onPointerUp);
            canvasElement.removeEventListener("dblclick", onDoubleClick);
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [camera, canvasElement, onPathDrawCancel, onPathDrawFinish, onPathDrawPoint, pathDraw]);
}

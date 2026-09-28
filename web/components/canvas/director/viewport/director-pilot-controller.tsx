import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { Euler, MathUtils, Raycaster, Spherical, Vector2, Vector3, type Object3D, type PerspectiveCamera } from "three";

import { DIRECTOR_PILOT_MOUSE_SENSITIVITY, DIRECTOR_PILOT_MOVE_SPEED, DIRECTOR_PILOT_ORBIT_SPEED, DIRECTOR_PILOT_RAYCAST_INTERVAL_MS, exitDirectorPointerLock, getDirectorPilotFovAfterWheel, getDirectorPilotIntent, isDirectorPilotMovementCode, isDirectorPointerLockedTo, isEditableDirectorPilotTarget, requestDirectorPointerLock, type DirectorPilotSnapshot } from "@/lib/zhiying/director/director-pilot";
import { constrainDirectorCameraPosition } from "@/lib/zhiying/director/director-path-collision";
import type { DirectorScene, DirectorVec3 } from "@/lib/zhiying/director/types";
import { useDirectorWorkbenchStore } from "../workbench-store";

const PILOT_MAX_FRAME_DELTA = 0.05;

function findDirectorObjectRoot(object: Object3D | null) {
    let current = object;
    while (current) {
        if (typeof current.userData?.directorObjectId === "string") return current;
        current = current.parent;
    }
    return null;
}

/**
 * FPS 掌镜控制器（fork CameraPilotController 移植）：pointer lock 接管自由相机，
 * WASD 平移 / QE 升降 / 鼠标转向 / 滚轮调 fov / F 锁定目标环绕 / Enter 落关键帧 / Esc 退出。
 * 只写 freeCamera 与 UI-only store——不碰场景数据；落帧走 onRecord 回调由 workbench commit。
 */
export function DirectorPilotController({ active, camera, scene, onRecord }: { active: boolean; camera: PerspectiveCamera; scene: DirectorScene; onRecord: (snapshot: DirectorPilotSnapshot) => void }) {
    const { gl, scene: threeScene, invalidate } = useThree();
    const pressedCodesRef = useRef(new Set<string>());
    const orientationRef = useRef(new Euler(0, 0, 0, "YXZ"));
    const pendingLockedMouseRef = useRef({ x: 0, y: 0 });
    const focusDistanceRef = useRef(6);
    const raycasterRef = useRef(new Raycaster());
    const screenCenterRef = useRef(new Vector2(0, 0));
    const objectByIdRef = useRef(new Map<string, Object3D>());
    const trackableRootsRef = useRef<Object3D[]>([]);
    const lastRaycastAtRef = useRef(0);
    const lockedTargetObjectRef = useRef<Object3D | null>(null);
    const lastLockedTargetPositionRef = useRef<Vector3 | null>(null);
    const hadPointerLockRef = useRef(false);
    const snapshotRef = useRef<DirectorPilotSnapshot | null>(null);
    const onRecordRef = useRef(onRecord);
    // 存 store 本体而非 getState() 快照——后者会冻结成进模式时的旧状态，
    // 帧循环里 lock/hover/playing 永远读不到新值。
    const storeRef = useRef(useDirectorWorkbenchStore);
    const vectorsRef = useRef({ target: new Vector3(), offset: new Vector3(), spherical: new Spherical(), forward: new Vector3(), right: new Vector3(), delta: new Vector3() });

    onRecordRef.current = onRecord;

    // 悬停/锁定的射线目标缓存：freeCamera 是脱图相机，必须从 Canvas 的 scene 根遍历。
    // 对象集变化（掌镜中侧栏仍可增删）时重建，id→Object3D 映射保持新鲜。
    useEffect(() => {
        if (!active) return;
        objectByIdRef.current.clear();
        trackableRootsRef.current = [];
        threeScene.traverse((object) => {
            const objectId = object.userData?.directorObjectId;
            if (typeof objectId === "string" && !objectByIdRef.current.has(objectId)) {
                objectByIdRef.current.set(objectId, object);
                trackableRootsRef.current.push(object);
            }
        });
        const lockedId = useDirectorWorkbenchStore.getState().pilotLockedObjectId;
        lockedTargetObjectRef.current = lockedId ? objectByIdRef.current.get(lockedId) ?? null : null;
    }, [active, scene.objects, threeScene]);

    useEffect(() => {
        if (!active) {
            pressedCodesRef.current.clear();
            return;
        }
        const pilotCamera = camera;
        pilotCamera.updateMatrixWorld();
        orientationRef.current.setFromQuaternion(pilotCamera.quaternion, "YXZ");
        focusDistanceRef.current = 6;
        pendingLockedMouseRef.current = { x: 0, y: 0 };
        lastLockedTargetPositionRef.current = null;

        const target = gl.domElement;
        hadPointerLockRef.current = target ? isDirectorPointerLockedTo(target) : false;

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || isEditableDirectorPilotTarget(event.target)) return;
            if (isDirectorPilotMovementCode(event.code)) {
                event.preventDefault();
                event.stopImmediatePropagation();
                pressedCodesRef.current.add(event.code);
                return;
            }
            if (event.code === "Space") {
                event.preventDefault();
                event.stopImmediatePropagation();
                if (!event.repeat) storeRef.current.getState().setPlaying(!storeRef.current.getState().playing);
                return;
            }
            if (event.repeat) return;
            if (event.code === "KeyF") {
                event.preventDefault();
                event.stopImmediatePropagation();
                const state = storeRef.current.getState();
                if (state.pilotLockedObjectId || state.pilotLockedPoint) {
                    lockedTargetObjectRef.current = null;
                    lastLockedTargetPositionRef.current = null;
                    orientationRef.current.setFromQuaternion(pilotCamera.quaternion, "YXZ");
                    state.setPilotLockedObjectId(null);
                    state.setPilotLockedPoint(null);
                    return;
                }
                const hovered = state.pilotHoveredObjectId;
                if (hovered) {
                    lockedTargetObjectRef.current = objectByIdRef.current.get(hovered) ?? null;
                    lastLockedTargetPositionRef.current = null;
                    state.setPilotLockedObjectId(hovered);
                    return;
                }
                // 无对象可锁：在视线前方 focusDistance 处锁一个空间点（fork 同款语义）。
                const vectors = vectorsRef.current;
                const direction = vectors.forward.set(0, 0, -1).applyQuaternion(pilotCamera.quaternion).normalize();
                const point = vectors.target.copy(pilotCamera.position).addScaledVector(direction, focusDistanceRef.current);
                state.setPilotLockedPoint([point.x, point.y, point.z]);
                return;
            }
            if (event.code === "Enter" || event.code === "NumpadEnter") {
                event.preventDefault();
                event.stopImmediatePropagation();
                if (snapshotRef.current) onRecordRef.current(snapshotRef.current);
                return;
            }
            if (event.code === "Escape") {
                event.preventDefault();
                event.stopImmediatePropagation();
                storeRef.current.getState().setPiloting(false);
            }
        };
        const onKeyUp = (event: KeyboardEvent) => pressedCodesRef.current.delete(event.code);
        const onMouseMove = (event: MouseEvent) => {
            if (!target || !isDirectorPointerLockedTo(target)) return;
            const state = storeRef.current.getState();
            if (state.pilotLockedObjectId || state.pilotLockedPoint) {
                pendingLockedMouseRef.current.x += event.movementX;
                pendingLockedMouseRef.current.y += event.movementY;
                return;
            }
            orientationRef.current.y -= event.movementX * DIRECTOR_PILOT_MOUSE_SENSITIVITY;
            orientationRef.current.x = MathUtils.clamp(orientationRef.current.x - event.movementY * DIRECTOR_PILOT_MOUSE_SENSITIVITY, -Math.PI / 2 + 0.025, Math.PI / 2 - 0.025);
        };
        const onWheel = (event: WheelEvent) => {
            event.preventDefault();
            pilotCamera.fov = getDirectorPilotFovAfterWheel(pilotCamera.fov, event.deltaY);
            pilotCamera.updateProjectionMatrix();
        };
        const onCanvasClick = () => {
            if (target && !isDirectorPointerLockedTo(target)) void requestDirectorPointerLock(target);
        };
        const onPointerLockChange = () => {
            if (!target) return;
            if (isDirectorPointerLockedTo(target)) {
                hadPointerLockRef.current = true;
                return;
            }
            // 曾持有锁而现在丢失（浏览器 Esc/切窗）→ 掌镜自然结束。
            if (hadPointerLockRef.current) {
                hadPointerLockRef.current = false;
                storeRef.current.getState().setPiloting(false);
            }
        };
        const clearPressed = () => pressedCodesRef.current.clear();

        window.addEventListener("keydown", onKeyDown, { capture: true });
        window.addEventListener("keyup", onKeyUp, { capture: true });
        window.addEventListener("blur", clearPressed);
        window.addEventListener("mousemove", onMouseMove);
        document.addEventListener("pointerlockchange", onPointerLockChange);
        if (target) {
            target.addEventListener("click", onCanvasClick);
            target.addEventListener("wheel", onWheel, { passive: false });
            void requestDirectorPointerLock(target);
        }
        return () => {
            pressedCodesRef.current.clear();
            window.removeEventListener("keydown", onKeyDown, { capture: true });
            window.removeEventListener("keyup", onKeyUp, { capture: true });
            window.removeEventListener("blur", clearPressed);
            window.removeEventListener("mousemove", onMouseMove);
            document.removeEventListener("pointerlockchange", onPointerLockChange);
            if (target) {
                target.removeEventListener("click", onCanvasClick);
                target.removeEventListener("wheel", onWheel);
                if (isDirectorPointerLockedTo(target)) void exitDirectorPointerLock();
            }
        };
    }, [active, camera, gl.domElement]);

    useFrame((_state, delta) => {
        if (!active) return;
        const pilotCamera = camera;
        const store = storeRef.current.getState();
        const intent = getDirectorPilotIntent(pressedCodesRef.current);
        const vectors = vectorsRef.current;
        const target = vectors.target;
        const frameDelta = Math.min(Math.max(delta, 0), PILOT_MAX_FRAME_DELTA);
        const now = typeof performance === "undefined" ? Date.now() : performance.now();

        let hasLockedFocus = false;
        if (store.pilotLockedObjectId) {
            const lockedObject = lockedTargetObjectRef.current ?? objectByIdRef.current.get(store.pilotLockedObjectId) ?? null;
            if (!lockedObject) {
                store.setPilotLockedObjectId(null);
            } else {
                lockedTargetObjectRef.current = lockedObject;
                lockedObject.getWorldPosition(target);
                // 目标带轨迹时跟随平移：锁的是「跟拍」不是「站位环绕」。
                if (lastLockedTargetPositionRef.current) {
                    vectors.delta.copy(target).sub(lastLockedTargetPositionRef.current);
                    pilotCamera.position.add(vectors.delta);
                    lastLockedTargetPositionRef.current.copy(target);
                } else {
                    lastLockedTargetPositionRef.current = new Vector3().copy(target);
                }
                hasLockedFocus = true;
            }
        } else if (store.pilotLockedPoint) {
            target.set(...store.pilotLockedPoint);
            hasLockedFocus = true;
        }

        if (hasLockedFocus) {
            // 锁定模式：球面环绕。A/D 与鼠标 X 转方位角，鼠标 Y 转俯仰，W/S 推拉半径，E/Q 升降。
            const offset = vectors.offset.copy(pilotCamera.position).sub(target);
            if (offset.lengthSq() < 0.01) offset.set(0, 0, 1);
            const spherical = vectors.spherical.setFromVector3(offset);
            spherical.theta -= intent.strafe * DIRECTOR_PILOT_ORBIT_SPEED * frameDelta;
            spherical.theta -= pendingLockedMouseRef.current.x * DIRECTOR_PILOT_MOUSE_SENSITIVITY;
            spherical.phi = MathUtils.clamp(spherical.phi + pendingLockedMouseRef.current.y * DIRECTOR_PILOT_MOUSE_SENSITIVITY, 0.08, Math.PI - 0.08);
            spherical.radius = Math.max(0.35, spherical.radius - intent.forward * DIRECTOR_PILOT_MOVE_SPEED * frameDelta);
            pendingLockedMouseRef.current = { x: 0, y: 0 };
            pilotCamera.position.copy(target).add(vectors.offset.setFromSpherical(spherical));
            pilotCamera.position.y += intent.vertical * DIRECTOR_PILOT_MOVE_SPEED * frameDelta;
            pilotCamera.lookAt(target);
        } else {
            lastLockedTargetPositionRef.current = null;
            pilotCamera.quaternion.setFromEuler(orientationRef.current);
            const forward = vectors.forward.set(0, 0, -1).applyQuaternion(pilotCamera.quaternion).normalize();
            const right = vectors.right.set(1, 0, 0).applyQuaternion(pilotCamera.quaternion).normalize();
            pilotCamera.position.addScaledVector(forward, intent.forward * DIRECTOR_PILOT_MOVE_SPEED * frameDelta);
            pilotCamera.position.addScaledVector(right, intent.strafe * DIRECTOR_PILOT_MOVE_SPEED * frameDelta);
            pilotCamera.position.y += intent.vertical * DIRECTOR_PILOT_MOVE_SPEED * frameDelta;
            target.copy(pilotCamera.position).addScaledVector(forward, focusDistanceRef.current);
        }

        // 路径碰撞：掌镜相机同样不穿地不穿物（fork parity）。
        if (scene.pathCollisionEnabled) {
            const clamped = constrainDirectorCameraPosition(pilotCamera.position.toArray() as DirectorVec3, scene);
            pilotCamera.position.set(...clamped);
        }
        pilotCamera.updateMatrixWorld();

        if (now - lastRaycastAtRef.current >= DIRECTOR_PILOT_RAYCAST_INTERVAL_MS) {
            lastRaycastAtRef.current = now;
            raycasterRef.current.setFromCamera(screenCenterRef.current, pilotCamera);
            const intersections = raycasterRef.current.intersectObjects(trackableRootsRef.current, true);
            let hoveredId: string | null = null;
            for (const intersection of intersections) {
                const root = findDirectorObjectRoot(intersection.object);
                if (root) {
                    hoveredId = root.userData.directorObjectId as string;
                    break;
                }
            }
            if (hoveredId !== store.pilotHoveredObjectId) store.setPilotHoveredObjectId(hoveredId);
        }

        const pilotRotation = new Euler().setFromQuaternion(pilotCamera.quaternion, "YXZ");
        snapshotRef.current = {
            position: [pilotCamera.position.x, pilotCamera.position.y, pilotCamera.position.z],
            rotation: [pilotRotation.x, pilotRotation.y, pilotRotation.z],
            target: [target.x, target.y, target.z],
            fov: pilotCamera.fov,
        };
        // 视口是 demand 渲染：掌镜需要逐帧驱动，每帧尾自 invalidate 形成连续帧环。
        invalidate();
    });

    return null;
}

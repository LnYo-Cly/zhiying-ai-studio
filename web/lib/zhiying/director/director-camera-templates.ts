import { nanoid } from "nanoid";
import { Vector3 } from "three";

import { interpolateDirectorTransform } from "./director-scene";
import type { DirectorCamera, DirectorKeyframe, DirectorObject, DirectorScene, DirectorShot, DirectorVec3 } from "./types";

export type DirectorCameraTemplateId = "follow" | "track" | "closeup";

export const DIRECTOR_CAMERA_TEMPLATES: Array<{ id: DirectorCameraTemplateId; name: string; summary: string }> = [
    { id: "follow", name: "相对位置跟随", summary: "摄影机与目标保持初始相对位差，随人物走位平移" },
    { id: "track", name: "轨迹跟拍", summary: "摄影机在路径侧向平行移动，始终侧拍人物" },
    { id: "closeup", name: "特写片段", summary: "贴近人物头部的近景，末段轻微推近" },
];

/** 模板采样密度：关键帧过多只剩噪音，人也没法继续手改。 */
const TEMPLATE_SAMPLES = 6;
const TARGET_HEIGHT = 1.4;
const HEAD_HEIGHT = 1.55;

function actorPositionAt(object: DirectorObject, time: number): DirectorVec3 {
    return interpolateDirectorTransform(object.transform, object.keyframes, time).position;
}

function makeKeyframe(time: number, position: DirectorVec3, target: DirectorVec3, rotation: DirectorVec3): DirectorKeyframe {
    return { id: nanoid(), time, transform: { position, rotation, scale: [1, 1, 1] }, target };
}

/** 目标无有效路径（位移≈0）时 follow/track 退化为首尾两帧，避免生成一串同位关键帧。 */
function sampleTimes(duration: number, object: DirectorObject): number[] {
    const times = Array.from({ length: TEMPLATE_SAMPLES }, (_, index) => (duration * index) / (TEMPLATE_SAMPLES - 1));
    const first = actorPositionAt(object, 0);
    const last = actorPositionAt(object, duration);
    const moving = Math.hypot(last[0] - first[0], last[1] - first[1], last[2] - first[2]) > 0.05;
    return moving ? times : [0, duration];
}

function followKeyframes(camera: DirectorCamera, object: DirectorObject, duration: number): DirectorKeyframe[] {
    const times = sampleTimes(duration, object);
    const offset = new Vector3(...camera.transform.position).sub(new Vector3(...actorPositionAt(object, 0)));
    return times.map((time) => {
        const actor = actorPositionAt(object, time);
        const position = new Vector3(...actor).add(offset);
        return makeKeyframe(time, position.toArray() as DirectorVec3, [actor[0], actor[1] + TARGET_HEIGHT, actor[2]], camera.transform.rotation);
    });
}

function trackKeyframes(camera: DirectorCamera, object: DirectorObject, duration: number): DirectorKeyframe[] {
    const times = sampleTimes(duration, object);
    const distance = Math.max(1.5, new Vector3(...camera.transform.position).distanceTo(new Vector3(...actorPositionAt(object, 0))));
    return times.map((time, index) => {
        const actor = actorPositionAt(object, time);
        const ahead = actorPositionAt(object, Math.min(duration, time + 0.25));
        const behind = actorPositionAt(object, Math.max(0, time - 0.25));
        const direction = new Vector3(ahead[0] - behind[0], 0, ahead[2] - behind[2]);
        if (direction.lengthSq() < 1e-6) direction.set(0, 0, 1);
        direction.normalize();
        // 侧向 = 路径方向 × up，取与当前相机同侧的一侧，避免机位瞬移到对面。
        const lateral = new Vector3(-direction.z, 0, direction.x);
        const current = new Vector3(...camera.transform.position).sub(new Vector3(...actor));
        if (lateral.dot(new Vector3(current.x, 0, current.z)) < 0) lateral.negate();
        const position = new Vector3(actor[0] + lateral.x * distance, actor[1] + Math.max(1.2, current.y), actor[2] + lateral.z * distance);
        void index;
        return makeKeyframe(time, position.toArray() as DirectorVec3, [actor[0], actor[1] + TARGET_HEIGHT, actor[2]], camera.transform.rotation);
    });
}

function closeupKeyframes(camera: DirectorCamera, object: DirectorObject, duration: number): DirectorKeyframe[] {
    const head = actorPositionAt(object, 0);
    const toward = new Vector3(...camera.transform.position).sub(new Vector3(head[0], head[1], head[2]));
    toward.y = 0;
    if (toward.lengthSq() < 1e-6) toward.set(0, 0, 1);
    toward.normalize();
    const near = (depth: number): DirectorVec3 => [head[0] + toward.x * depth, head[1] + HEAD_HEIGHT, head[2] + toward.z * depth];
    const target: DirectorVec3 = [head[0], head[1] + HEAD_HEIGHT, head[2]];
    return [makeKeyframe(0, near(1.1), target, camera.transform.rotation), makeKeyframe(duration, near(0.7), target, camera.transform.rotation)];
}

/**
 * 应用机位模板：写摄影机关键帧（含随动 target）与首帧取景，特写同时改景别。
 * 产物是普通关键帧——生成后可在时间轴继续改，与「可转路径片段」语义一致。
 * 目标/镜头/摄影机任一缺失或目标无演员语义时返回原 scene 引用。
 */
export function applyDirectorCameraTemplate(scene: DirectorScene, input: { shotId: string; templateId: DirectorCameraTemplateId; targetObjectId: string }): DirectorScene {
    const shot = scene.shots.find((item) => item.id === input.shotId);
    const camera = shot ? scene.cameras.find((item) => item.id === shot.cameraId) : null;
    const target = scene.objects.find((item) => item.id === input.targetObjectId);
    if (!shot || !camera || !target || (target.kind !== "actor" && target.primitive !== "character")) return scene;
    const duration = Math.max(0.5, shot.duration);
    const keyframes = input.templateId === "follow" ? followKeyframes(camera, target, duration) : input.templateId === "track" ? trackKeyframes(camera, target, duration) : closeupKeyframes(camera, target, duration);
    const first = keyframes[0];
    const cameras = scene.cameras.map((item) => item.id === camera.id ? { ...item, transform: first.transform, target: first.target!, keyframes } : item);
    const shots = scene.shots.map((item) => item.id === shot.id && input.templateId === "closeup" ? { ...item, shotSize: "close_up" as DirectorShot["shotSize"] } : item);
    return { ...scene, cameras, shots };
}

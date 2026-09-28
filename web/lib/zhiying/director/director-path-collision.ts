import type { DirectorObject, DirectorScene, DirectorTransform, DirectorVec3 } from "./types";

/**
 * 路径碰撞（fork schema/pathCollision.ts 移植）：场景级开关 `pathCollisionEnabled`。
 * - 障碍物 = 可见的静态道具（primitive/model/billboard，无 transform 关键帧）。
 * - 演员/带轨迹对象：XZ 推出障碍包围盒；演员（persona.heightPolicy!=="free"）贴地 y=0。
 * - 摄影机：y 不低于地面净高，XYZ 推出障碍盒。
 * `persona.avoidCollision === false` 的对象豁免（F3 埋的移动辅助语义在此接管执行层）。
 */

type Bounds = { min: DirectorVec3; max: DirectorVec3 };

const DIRECTOR_COLLISION_ACTOR_CLEARANCE = 0.32;
const DIRECTOR_COLLISION_CAMERA_CLEARANCE = 0.18;

function directorCollisionObstacleBounds(object: DirectorObject): Bounds {
    const [x, y, z] = object.transform.position;
    const [sx, sy, sz] = object.transform.scale.map((value) => Math.max(0.05, Math.abs(value))) as DirectorVec3;
    const halfX = sx * 0.55;
    const halfZ = sz * 0.55;
    const height = sy * (object.primitive === "sphere" ? 1 : 1.2);
    return { min: [x - halfX, y, z - halfZ], max: [x + halfX, y + height, z + halfZ] };
}

/** 障碍物白名单：可见静态布景；有 transform 关键帧的运动物不当障碍（它自己会躲）。 */
export function directorCollisionObstacles(objects: DirectorObject[]) {
    return objects.filter((object) =>
        object.visible !== false && !object.keyframes.length && object.kind !== "actor" && object.primitive !== "character");
}

export function directorCollisionTargetable(object: DirectorObject) {
    return object.kind === "actor" || object.primitive === "character" || object.keyframes.length > 0;
}

function pushOutside2D(position: DirectorVec3, bounds: Bounds, clearance: number): DirectorVec3 {
    const minX = bounds.min[0] - clearance;
    const maxX = bounds.max[0] + clearance;
    const minZ = bounds.min[2] - clearance;
    const maxZ = bounds.max[2] + clearance;
    if (position[0] <= minX || position[0] >= maxX || position[2] <= minZ || position[2] >= maxZ) return position;
    const exits = [
        { axis: 0, value: minX, distance: position[0] - minX },
        { axis: 0, value: maxX, distance: maxX - position[0] },
        { axis: 2, value: minZ, distance: position[2] - minZ },
        { axis: 2, value: maxZ, distance: maxZ - position[2] },
    ].sort((left, right) => left.distance - right.distance);
    const next = [...position] as DirectorVec3;
    next[exits[0].axis] = exits[0].value;
    return next;
}

function pushOutside3D(position: DirectorVec3, bounds: Bounds, clearance: number, floorY: number): DirectorVec3 {
    const min = bounds.min.map((value) => value - clearance) as DirectorVec3;
    const max = bounds.max.map((value) => value + clearance) as DirectorVec3;
    if (position.some((value, axis) => value <= min[axis] || value >= max[axis])) return position;
    const exits = ([0, 1, 2] as const).flatMap((axis) => [
        { axis, value: min[axis], distance: position[axis] - min[axis] },
        { axis, value: max[axis], distance: max[axis] - position[axis] },
    ]).filter((exit) => exit.axis !== 1 || exit.value >= floorY)
        .sort((left, right) => left.distance - right.distance);
    const next = [...position] as DirectorVec3;
    next[exits[0].axis] = exits[0].value;
    return next;
}

/**
 * 对象约束：演员（kind==="actor"/primitive==="character"）贴地 y=0；
 * persona.heightPolicy==="free" 的演员不贴地（悬浮设定）。persona.avoidCollision===false 整体豁免。
 */
export function constrainDirectorObjectTransform(object: DirectorObject, transform: DirectorTransform, scene: Pick<DirectorScene, "pathCollisionEnabled" | "objects">): DirectorTransform {
    if (!scene.pathCollisionEnabled) return transform;
    if (object.persona?.avoidCollision === false) return transform;
    const isActor = object.kind === "actor" || object.primitive === "character";
    if (!isActor && !object.keyframes.length) return transform;
    let position = [...transform.position] as DirectorVec3;
    if (isActor && object.persona?.heightPolicy !== "free") position[1] = 0;
    for (const obstacle of directorCollisionObstacles(scene.objects).filter((item) => item.id !== object.id)) {
        position = pushOutside2D(position, directorCollisionObstacleBounds(obstacle), DIRECTOR_COLLISION_ACTOR_CLEARANCE);
    }
    return { ...transform, position };
}

/** 摄影机约束：不穿地（y≥净高）、三轴推出障碍盒；推向下的面被过滤掉（不会把相机压进地下）。 */
export function constrainDirectorCameraPosition(position: DirectorVec3, scene: Pick<DirectorScene, "pathCollisionEnabled" | "objects">): DirectorVec3 {
    if (!scene.pathCollisionEnabled) return position;
    const floorY = DIRECTOR_COLLISION_CAMERA_CLEARANCE;
    let next: DirectorVec3 = [position[0], Math.max(position[1], floorY), position[2]];
    for (const obstacle of directorCollisionObstacles(scene.objects)) {
        next = pushOutside3D(next, directorCollisionObstacleBounds(obstacle), DIRECTOR_COLLISION_CAMERA_CLEARANCE, floorY);
    }
    return next;
}

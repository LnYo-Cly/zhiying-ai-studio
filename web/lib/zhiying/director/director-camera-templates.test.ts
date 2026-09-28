import { describe, expect, it } from "vitest";

import { applyDirectorCameraTemplate } from "./director-camera-templates";
import { createDirectorCamera, createDirectorScene, interpolateDirectorCameraTarget, upsertDirectorKeyframe } from "./director-scene";
import type { DirectorScene, DirectorVec3 } from "./types";

function sceneWithMovingActor(): { scene: DirectorScene; shotId: string; cameraId: string; actorId: string } {
    const scene = createDirectorScene("模板测试");
    const actor = scene.objects[0];
    // 让演员在镜头时长内从 [0,0,0] 走到 [4,0,2]。
    const moved = {
        ...actor,
        keyframes: upsertDirectorKeyframe([], 0, { ...actor.transform }).concat(
            upsertDirectorKeyframe([], scene.shots[0].duration, { ...actor.transform, position: [4, 0, 2] as DirectorVec3 }),
        ),
    };
    const next: DirectorScene = { ...scene, objects: [moved] };
    return { scene: next, shotId: scene.shots[0].id, cameraId: scene.cameras[0].id, actorId: actor.id };
}

describe("applyDirectorCameraTemplate", () => {
    it("相对位置跟随：相机随演员平移且保持初始相对位差，target 锁定演员胸口", () => {
        const { scene, shotId, cameraId, actorId } = sceneWithMovingActor();
        const camera = scene.cameras[0];
        const offset = [camera.transform.position[0], camera.transform.position[1], camera.transform.position[2]];
        const next = applyDirectorCameraTemplate(scene, { shotId, templateId: "follow", targetObjectId: actorId });
        expect(next).not.toBe(scene);
        const nextCamera = next.cameras.find((item) => item.id === cameraId)!;
        expect(nextCamera.keyframes.length).toBeGreaterThanOrEqual(3);
        // 末帧：相机 = 演员终点 + 初始位差。
        const last = nextCamera.keyframes[nextCamera.keyframes.length - 1];
        expect(last.transform.position[0]).toBeCloseTo(4 + offset[0], 5);
        expect(last.transform.position[2]).toBeCloseTo(2 + offset[2], 5);
        expect(last.target![0]).toBeCloseTo(4, 5);
        // 首帧取景同步写入相机 transform。
        expect(nextCamera.transform.position).toEqual(nextCamera.keyframes[0].transform.position);
        // 关键帧普通可编辑：easing/target 字段都在，可继续改。
        expect(nextCamera.keyframes.every((key) => key.target)).toBe(true);
    });

    it("目标静止时退化为首尾两帧", () => {
        const scene = createDirectorScene("静止");
        const next = applyDirectorCameraTemplate(scene, { shotId: scene.shots[0].id, templateId: "follow", targetObjectId: scene.objects[0].id });
        expect(next.cameras[0].keyframes).toHaveLength(2);
    });

    it("轨迹跟拍：侧向位平行移动，与初始机位同侧", () => {
        const { scene, shotId, cameraId, actorId } = sceneWithMovingActor();
        const camera = scene.cameras[0];
        const next = applyDirectorCameraTemplate(scene, { shotId, templateId: "track", targetObjectId: actorId });
        const keys = next.cameras.find((item) => item.id === cameraId)!.keyframes;
        expect(keys.length).toBeGreaterThanOrEqual(3);
        // 所有帧的 target 都是当时演员胸口 → 跟拍语义。
        for (const key of keys) expect(key.target).toBeDefined();
        // 首帧机位与初始相机在路径同一侧（XZ 点积同号，不瞬移到对面）。
        const dot = keys[0].transform.position[0] * camera.transform.position[0] + keys[0].transform.position[2] * camera.transform.position[2];
        expect(dot).toBeGreaterThan(0);
    });

    it("特写片段：两帧推近 + shotSize 写 close_up", () => {
        const { scene, shotId, actorId } = sceneWithMovingActor();
        const next = applyDirectorCameraTemplate(scene, { shotId, templateId: "closeup", targetObjectId: actorId });
        const keys = next.cameras[0].keyframes;
        expect(keys).toHaveLength(2);
        expect(next.shots[0].shotSize).toBe("close_up");
        const head = [0, 1.55, 0];
        const d0 = Math.hypot(keys[0].transform.position[0] - head[0], keys[0].transform.position[2] - head[2]);
        const d1 = Math.hypot(keys[1].transform.position[0] - head[0], keys[1].transform.position[2] - head[2]);
        expect(d1).toBeLessThan(d0);
    });

    it("非演员目标/缺镜头返回原 scene 引用（不产生历史噪音）", () => {
        const scene = createDirectorScene("守卫");
        const same = applyDirectorCameraTemplate(scene, { shotId: scene.shots[0].id, templateId: "follow", targetObjectId: "missing" });
        expect(same).toBe(scene);
        const withBox: DirectorScene = { ...scene, objects: [...scene.objects, { ...scene.objects[0], id: "box1", kind: "primitive", primitive: "box" }] };
        expect(applyDirectorCameraTemplate(withBox, { shotId: scene.shots[0].id, templateId: "follow", targetObjectId: "box1" })).toBe(withBox);
    });
});

describe("interpolateDirectorCameraTarget：随动 target 插值", () => {
    it("无 target 关键帧回退静态 target；有 target 时按帧间插值", () => {
        const camera = createDirectorCamera();
        const base = camera.target;
        expect(interpolateDirectorCameraTarget(base, [], 1)).toEqual(base);
        const keys = [
            { id: "k1", time: 0, transform: camera.transform, target: [0, 1, 0] as DirectorVec3 },
            { id: "k2", time: 2, transform: camera.transform, target: [4, 1, 0] as DirectorVec3 },
        ];
        expect(interpolateDirectorCameraTarget(base, keys, 1)).toEqual([2, 1, 0]);
    });
});

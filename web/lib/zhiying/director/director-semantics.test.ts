import { describe, expect, it } from "vitest";

import { advanceDirectorPlayhead, resolveDirectorCameraAlignment, resolveDirectorKeyframeRecord, resolveDirectorObjectTransformEdit, snapDirectorTime } from "./director-animation-semantics";
import { createDirectorCamera, createDirectorObject, createDirectorScene, directorIdentityTransform, removeDirectorSceneKeyframe, upsertDirectorKeyframe } from "./director-scene";
import { describeDirectorSaveStatus, resolveDirectorCloseOutcome, shouldBlockDirectorUnload, shouldOfferDirectorDraftRecovery, type DirectorSaveProgress } from "./director-save-wiring";
import type { DirectorDraftEnvelope } from "./director-save";
import type { DirectorTransform } from "./types";

const baseProgress: DirectorSaveProgress = { revision: 1, confirmedRevision: 1, status: "saved", draftStored: false };

describe("snapDirectorTime / advanceDirectorPlayhead", () => {
    it("吸附到帧网格并收敛非法输入", () => {
        expect(snapDirectorTime(0.51, 24)).toBeCloseTo(12 / 24);
        expect(snapDirectorTime(-2, 24)).toBe(0);
        expect(snapDirectorTime(0.5, 0)).toBeCloseTo(0.5);
    });
    it("播放头按时长循环", () => {
        expect(advanceDirectorPlayhead(4.5, 1, 5)).toBeCloseTo(0.5);
        expect(advanceDirectorPlayhead(0, 1, 0)).toBe(0);
        expect(advanceDirectorPlayhead(Number.NaN, 1, 5)).toBeCloseTo(1);
    });
});

describe("resolveDirectorKeyframeRecord", () => {
    it("取值用 raw 播放头、写入用吸附时间", () => {
        const base = directorIdentityTransform([0, 0, 0]);
        const kf = upsertDirectorKeyframe([], 0, directorIdentityTransform([0, 0, 0]));
        const kf2 = upsertDirectorKeyframe(kf, 2, directorIdentityTransform([4, 0, 0]));
        const record = resolveDirectorKeyframeRecord({ base, keyframes: kf2, rawTime: 1, snappedTime: 1 });
        expect(record.time).toBe(1);
        // t=1 处插值结果是 [2,0,0]，写回的关键帧持有渲染值而非 base。
        expect(record.transform.position[0]).toBeCloseTo(2);
        expect(record.keyframes.length).toBe(3);
    });
});

describe("resolveDirectorObjectTransformEdit", () => {
    const base = directorIdentityTransform([1, 0, 0]);
    const edited: DirectorTransform = { position: [3, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
    it("autoKey：只写关键帧，base 不动", () => {
        const out = resolveDirectorObjectTransformEdit({ base, keyframes: [], rendered: base, edited, autoKey: true, time: 0.5 });
        expect(out.transform).toBe(base);
        expect(out.keyframes).toHaveLength(1);
        expect(out.keyframes[0].transform.position[0]).toBe(3);
    });
    it("无轨道静态编辑：直接改 transform", () => {
        const out = resolveDirectorObjectTransformEdit({ base, keyframes: [], rendered: base, edited, autoKey: false, time: 0 });
        expect(out.transform.position[0]).toBe(3);
        expect(out.keyframes).toHaveLength(0);
    });
    it("有轨道非 autoKey：增量同时落到 base 与所有关键帧", () => {
        const kf = upsertDirectorKeyframe([], 0, directorIdentityTransform([5, 0, 0]));
        const rendered = interpolateAt(kf, 0);
        const editedKf: DirectorTransform = { ...rendered, position: [7, 0, 0] };
        const out = resolveDirectorObjectTransformEdit({ base, keyframes: kf, rendered, edited: editedKf, autoKey: false, time: 0 });
        expect(out.transform.position[0]).toBeCloseTo(3);
        expect(out.keyframes[0].transform.position[0]).toBeCloseTo(7);
    });
});

function interpolateAt(keyframes: ReturnType<typeof upsertDirectorKeyframe>, _time: number): DirectorTransform {
    return keyframes[0].transform;
}

describe("resolveDirectorCameraAlignment", () => {
    it("无轨道改基础 transform；有轨道写当前播放头关键帧", () => {
        const camera = createDirectorCamera();
        const aligned = resolveDirectorCameraAlignment(camera, directorIdentityTransform([9, 9, 9]), 0);
        expect(aligned.transform.position).toEqual([9, 9, 9]);
        const tracked = { ...camera, keyframes: upsertDirectorKeyframe([], 0, camera.transform) };
        const aligned2 = resolveDirectorCameraAlignment(tracked, directorIdentityTransform([9, 9, 9]), 1);
        expect(aligned2.transform).toBe(tracked.transform);
        expect(aligned2.keyframes.find((k) => k.time === 1)?.transform.position).toEqual([9, 9, 9]);
    });
});

describe("removeDirectorSceneKeyframe 未命中同引用返回", () => {
    it("对象与关键帧都不存在时返回原 scene", () => {
        const scene = createDirectorScene();
        expect(removeDirectorSceneKeyframe(scene, { kind: "object", objectId: "ghost", keyframeId: "ghost" })).toBe(scene);
    });
});

describe("保存状态与关闭决策", () => {
    it("错误态区分草稿是否已保留", () => {
        expect(describeDirectorSaveStatus({ ...baseProgress, status: "error", draftStored: true }).label).toContain("草稿已保留");
        expect(describeDirectorSaveStatus({ ...baseProgress, status: "error" }).label).toContain("本地草稿也未写入");
        expect(describeDirectorSaveStatus({ ...baseProgress, status: "dirty", confirmedRevision: 0 }).retryable).toBe(true);
        expect(describeDirectorSaveStatus(baseProgress)).toMatchObject({ label: "已保存", tone: "idle", retryable: false });
    });
    it("关闭决策映射到三种用户可见后果", () => {
        expect(resolveDirectorCloseOutcome("close")).toEqual({ kind: "close" });
        expect(resolveDirectorCloseOutcome("offer-draft-exit").kind).toBe("confirm-draft-exit");
        expect(resolveDirectorCloseOutcome("stay").kind).toBe("blocked");
    });
    it("beforeunload 只在未确认或无草稿错误时拦截", () => {
        expect(shouldBlockDirectorUnload({ ...baseProgress, confirmedRevision: 0 })).toBe(true);
        expect(shouldBlockDirectorUnload({ ...baseProgress, status: "error" })).toBe(true);
        expect(shouldBlockDirectorUnload({ ...baseProgress, status: "error", draftStored: true })).toBe(false);
        expect(shouldBlockDirectorUnload(baseProgress)).toBe(false);
    });
});

describe("shouldOfferDirectorDraftRecovery", () => {
    const scene = createDirectorScene();
    const candidate: DirectorDraftEnvelope = { schemaVersion: 1, sceneId: scene.id, baseUpdatedAt: scene.updatedAt, scene: { ...scene, updatedAt: "2999-01-01T00:00:00.000Z" }, revision: 2, savedAt: 1 };
    it("草稿比权威新才提示恢复", () => {
        expect(shouldOfferDirectorDraftRecovery({ candidate, authoritativeScene: scene })).toBe(true);
        expect(shouldOfferDirectorDraftRecovery({ candidate: { ...candidate, sceneId: "other" }, authoritativeScene: scene })).toBe(false);
        expect(shouldOfferDirectorDraftRecovery({ candidate: { ...candidate, baseUpdatedAt: "1970-01-01T00:00:00.000Z" }, authoritativeScene: scene })).toBe(false);
        expect(shouldOfferDirectorDraftRecovery({ candidate: null, authoritativeScene: scene })).toBe(false);
    });
});

import { describe, expect, it } from "vitest";

import { directorRigProfileLabel, inferDirectorRigProfile } from "./director-model-rigging";

describe("inferDirectorRigProfile：骨架族侦测", () => {
    it("Mixamo 前缀命中 mixamo", () => {
        expect(inferDirectorRigProfile(["mixamorigHips", "mixamorigSpine", "mixamorigLeftArm"])).toBe("mixamo");
    });

    it("UE4 mannequin 命名命中 ue4", () => {
        expect(inferDirectorRigProfile(["pelvis", "spine_01", "spine_02", "clavicle_l", "thigh_r", "calf_l", "ball_r"])).toBe("ue4");
    });

    it("Biped 命名命中 bip", () => {
        expect(inferDirectorRigProfile(["Bip001", "Bip001 Pelvis", "Bip001 L Thigh", "Bip001 Spine"])).toBe("bip");
    });

    it("普通人形命名归 generic；无骨骼归 unknown", () => {
        expect(inferDirectorRigProfile(["Hips", "Spine", "LeftArm", "RightFoot"])).toBe("generic");
        expect(inferDirectorRigProfile([])).toBe("unknown");
    });
});

describe("directorRigProfileLabel", () => {
    it("五族都有中文标签", () => {
        for (const profile of ["mixamo", "ue4", "bip", "generic", "unknown"] as const) expect(directorRigProfileLabel(profile)).toBeTruthy();
        expect(directorRigProfileLabel(undefined)).toBe("未知骨架");
    });
});

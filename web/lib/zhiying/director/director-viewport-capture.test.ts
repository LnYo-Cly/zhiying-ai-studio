import { describe, expect, it } from "vitest";

import { createDirectorScene } from "./director-scene";
import { exportSceneJson } from "./director-viewport-capture";

describe("director-viewport-capture：工程 JSON 导出", () => {
    it("导出的 JSON 可完整还原 DirectorScene（含镜头/关键帧）", async () => {
        const scene = createDirectorScene("测试场景");
        const blob = exportSceneJson(scene);
        expect(blob.type).toBe("application/json");
        const restored = JSON.parse(await blob.text());
        expect(restored).toEqual(scene);
        expect(restored.shots.length).toBeGreaterThan(0);
    });
});

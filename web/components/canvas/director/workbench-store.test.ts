import { beforeEach, describe, expect, it } from "vitest";

import { useDirectorWorkbenchStore } from "./workbench-store";

describe("workbench store：四视图与取景耦合", () => {
    beforeEach(() => {
        useDirectorWorkbenchStore.getState().reset();
    });

    it("切单视图自动退出四视图（toolbar/双击窗格走同一入口）", () => {
        const store = useDirectorWorkbenchStore.getState();
        store.setQuadView(true);
        expect(useDirectorWorkbenchStore.getState().quadView).toBe(true);
        store.setViewMode("top");
        expect(useDirectorWorkbenchStore.getState()).toMatchObject({ viewMode: "top", quadView: false });
    });

    it("displayMode/quadView 是纯视口状态：不进 scene、不产生历史", () => {
        const store = useDirectorWorkbenchStore.getState();
        store.setDisplayMode("xray");
        store.setQuadView(true);
        const state = useDirectorWorkbenchStore.getState();
        expect(state.displayMode).toBe("xray");
        expect(state.quadView).toBe(true);
        // store 状态面不持有任何 scene/历史字段——持久化污染在类型层面就不存在。
        expect("draft" in state).toBe(false);
        expect("history" in state).toBe(false);
    });

    it("PIP 是纯视口状态：关闭时锚点清空，名牌关闭同样清锚点", () => {
        const store = useDirectorWorkbenchStore.getState();
        store.setPip(true);
        store.setPipAnchors([{ id: "a1", name: "阿黎", x: 0.5, y: 0.5 }]);
        expect(useDirectorWorkbenchStore.getState().pipAnchors).toHaveLength(1);
        useDirectorWorkbenchStore.getState().setPipNameplates(false);
        expect(useDirectorWorkbenchStore.getState().pipAnchors).toEqual([]);
        useDirectorWorkbenchStore.getState().setPip(false);
        expect(useDirectorWorkbenchStore.getState()).toMatchObject({ pip: false, pipOutlines: true, pipNameplates: false, pipAnchors: [] });
    });

    it("setPipAnchors 等值跳过：坐标不变的重复帧不重渲染", () => {
        const store = useDirectorWorkbenchStore.getState();
        store.setPip(true);
        store.setPipAnchors([{ id: "a1", name: "阿黎", x: 0.50001, y: 0.49999 }]);
        const before = useDirectorWorkbenchStore.getState().pipAnchors;
        useDirectorWorkbenchStore.getState().setPipAnchors([{ id: "a1", name: "阿黎", x: 0.50002, y: 0.49998 }]);
        expect(useDirectorWorkbenchStore.getState().pipAnchors).toBe(before);
    });

    it("setRenderMode 仍夹在当前模式允许集", () => {
        const store = useDirectorWorkbenchStore.getState();
        store.setRenderMode("depth");
        expect(useDirectorWorkbenchStore.getState().renderMode).toBe("beauty");
        store.setMode("camera");
        useDirectorWorkbenchStore.getState().setRenderMode("depth");
        expect(useDirectorWorkbenchStore.getState().renderMode).toBe("depth");
    });
});

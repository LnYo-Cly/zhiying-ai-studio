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

    it("轨道画线是纯视口会话：切视图/开四视图都会中断并清空采样", () => {
        const store = useDirectorWorkbenchStore.getState();
        store.setPathDrawMode("drag");
        store.setPathDrawPoints([[0, 0, 0], [1, 0, 0]]);
        expect(useDirectorWorkbenchStore.getState().pathDrawPoints).toHaveLength(2);
        store.setViewMode("top");
        expect(useDirectorWorkbenchStore.getState()).toMatchObject({ pathDrawMode: null, pathDrawPoints: [] });
        useDirectorWorkbenchStore.getState().setPathDrawMode("click");
        useDirectorWorkbenchStore.getState().setPathDrawPoints([[0, 0, 0]]);
        useDirectorWorkbenchStore.getState().setQuadView(true);
        expect(useDirectorWorkbenchStore.getState()).toMatchObject({ pathDrawMode: null, pathDrawPoints: [] });
        // 重开画法会话清掉上次残留采样。
        useDirectorWorkbenchStore.getState().setPathDrawPoints([[9, 9, 9]]);
        useDirectorWorkbenchStore.getState().setPathDrawMode("drag");
        expect(useDirectorWorkbenchStore.getState().pathDrawPoints).toEqual([]);
    });

    it("成片预演：进入清场并落 CAM+自动播放，退出停播", () => {
        const store = useDirectorWorkbenchStore.getState();
        store.setQuadView(true);
        store.setPathDrawMode("drag");
        store.setPathDrawPoints([[0, 0, 0]]);
        store.setSelectedBone("hips");
        useDirectorWorkbenchStore.getState().setPreviewing(true);
        expect(useDirectorWorkbenchStore.getState()).toMatchObject({
            previewing: true, viewMode: "camera", quadView: false,
            pathDrawMode: null, pathDrawPoints: [], selectedBone: null, playing: true,
        });
        useDirectorWorkbenchStore.getState().setPreviewing(false);
        expect(useDirectorWorkbenchStore.getState()).toMatchObject({ previewing: false, playing: false });
    });

    it("预演期间手动切视图/开四视图=主动回到调整态", () => {
        const store = useDirectorWorkbenchStore.getState();
        store.setPreviewing(true);
        useDirectorWorkbenchStore.getState().setViewMode("free");
        expect(useDirectorWorkbenchStore.getState().previewing).toBe(false);
        useDirectorWorkbenchStore.getState().setPreviewing(true);
        useDirectorWorkbenchStore.getState().setQuadView(true);
        expect(useDirectorWorkbenchStore.getState().previewing).toBe(false);
    });

    it("掌镜：进入强制 free 并清场，悬停/锁定/计数为纯视口态", () => {
        const store = useDirectorWorkbenchStore.getState();
        store.setPreviewing(true);
        useDirectorWorkbenchStore.getState().setQuadView(true);
        useDirectorWorkbenchStore.getState().setSelectedObjectId("obj-1");
        useDirectorWorkbenchStore.getState().setPathDrawMode("drag");
        useDirectorWorkbenchStore.getState().setPiloting(true);
        expect(useDirectorWorkbenchStore.getState()).toMatchObject({
            piloting: true, viewMode: "free", quadView: false, previewing: false,
            pathDrawMode: null, selectedObjectId: null, playing: false, pilotWaypointCount: 0,
        });
        useDirectorWorkbenchStore.getState().setPilotHoveredObjectId("obj-2");
        useDirectorWorkbenchStore.getState().setPilotLockedObjectId("obj-2");
        useDirectorWorkbenchStore.getState().bumpPilotWaypointCount();
        expect(useDirectorWorkbenchStore.getState()).toMatchObject({ pilotHoveredObjectId: "obj-2", pilotLockedObjectId: "obj-2", pilotWaypointCount: 1 });
        // 锁空间点与锁对象互斥。
        useDirectorWorkbenchStore.getState().setPilotLockedPoint([1, 1, 1]);
        expect(useDirectorWorkbenchStore.getState()).toMatchObject({ pilotLockedObjectId: null, pilotLockedPoint: [1, 1, 1] });
        useDirectorWorkbenchStore.getState().setPiloting(false);
        expect(useDirectorWorkbenchStore.getState()).toMatchObject({ piloting: false, pilotHoveredObjectId: null, pilotLockedObjectId: null, pilotLockedPoint: null });
    });

    it("掌镜期间切视图/开四视图/进预演都会退出掌镜", () => {
        const store = useDirectorWorkbenchStore.getState();
        store.setPiloting(true);
        useDirectorWorkbenchStore.getState().setViewMode("camera");
        expect(useDirectorWorkbenchStore.getState().piloting).toBe(false);
        useDirectorWorkbenchStore.getState().setPiloting(true);
        useDirectorWorkbenchStore.getState().setPreviewing(true);
        expect(useDirectorWorkbenchStore.getState().piloting).toBe(false);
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

import { create } from "zustand";

import { DIRECTOR_DEFAULT_DISPLAY_MODE, type DirectorDisplayMode } from "@/lib/zhiying/director/director-display-modes";
import { DIRECTOR_DEFAULT_MODE, directorModeCapabilities, resolveDirectorModeTransition, type DirectorMode } from "@/lib/zhiying/director/director-modes";
import { DIRECTOR_DEFAULT_VIEW_MODE, type DirectorViewMode } from "@/lib/zhiying/director/director-view-modes";
import type { DirectorPathDrawMode } from "@/lib/zhiying/director/director-path-draw";
import type { DirectorPipAnchor } from "@/lib/zhiying/director/director-pip";
import type { DirectorRenderMode, DirectorVec3 } from "@/lib/zhiying/director/types";

type DirectorWorkbenchStore = {
    selectedObjectId: string | null;
    selectedBone: string | null;
    selectedLightId: string | null;
    mode: DirectorMode;
    /** 取景模式（3D/CAM/五个正交轴向）。纯视口状态，不影响一级模式的能力矩阵。 */
    viewMode: DirectorViewMode;
    transformMode: "translate" | "rotate" | "scale";
    renderMode: DirectorRenderMode;
    /** 物件显示模式（实体|半透|全灰）：正交于渲染视图，诊断视图激活时不生效。 */
    displayMode: DirectorDisplayMode;
    /** 四视图为视口布局（自由+三正交窗格），不是第八种取景模式：开启时输入只在自由窗格。 */
    quadView: boolean;
    /** 相机 PIP 浮窗（纯视口状态）：右上角 16:9 inset 渲染当前 shot 摄影机取景。 */
    pip: boolean;
    /** PIP 内白色轮廓（模型白边）开关。 */
    pipOutlines: boolean;
    /** PIP 内人物姓名牌开关。 */
    pipNameplates: boolean;
    /** PIP 名牌锚点（inset 归一化坐标），由渲染层每帧产出、覆盖层消费。 */
    pipAnchors: DirectorPipAnchor[];
    /** 轨道画法会话：非空时视口进入采点模式（拖画=按住采点，点绘=逐点点击）。UI-only。 */
    pathDrawMode: DirectorPathDrawMode | null;
    /** 当前画线会话的已采地面点（世界坐标）。高频写，消费方只有视口预览与完成提交。 */
    pathDrawPoints: DirectorVec3[];
    /** 成片预演：LibTV「场景调整|成片预演」pills 的预览半。UI-only——强制 CAM 取景+自动播放由 workbench 接线，这里只持有开关与清场语义。 */
    previewing: boolean;
    /** FPS 掌镜（fork CameraPilotController 语义）：pointer lock 接管 free 相机。UI-only。 */
    piloting: boolean;
    /** 掌镜准星悬停/锁定的场景对象与空间点（锁点用于无对象时的注视环绕）。 */
    pilotHoveredObjectId: string | null;
    pilotLockedObjectId: string | null;
    pilotLockedPoint: DirectorVec3 | null;
    /** 本次掌镜会话已落的机位轨迹点数（Enter 记录计数，进/出掌镜归零）。 */
    pilotWaypointCount: number;
    playhead: number;
    playing: boolean;
    autoKey: boolean;
    sequencerHeight: number;
    sequencerVisible: boolean;
    setSelectedObjectId: (id: string | null) => void;
    setSelectedBone: (bone: string | null) => void;
    setSelectedLightId: (id: string | null) => void;
    /** 切换一级模式。离开动画模式时一并停播、关 Auto Key、夹回合法渲染视图。 */
    setMode: (mode: DirectorMode) => void;
    /** 切换取景模式。UI-only：不写入 DirectorScene，不产生 undo/history。 */
    setViewMode: (mode: DirectorViewMode) => void;
    setTransformMode: (mode: DirectorWorkbenchStore["transformMode"]) => void;
    /** 切换渲染视图。当前模式不允许的视图一律忽略，不做静默降级。 */
    setRenderMode: (mode: DirectorRenderMode) => void;
    setDisplayMode: (mode: DirectorDisplayMode) => void;
    setQuadView: (quadView: boolean) => void;
    setPip: (pip: boolean) => void;
    setPipOutlines: (pipOutlines: boolean) => void;
    setPipNameplates: (pipNameplates: boolean) => void;
    setPipAnchors: (anchors: DirectorPipAnchor[]) => void;
    /** 进入/退出画法：切换或退出时清空已采点。 */
    setPathDrawMode: (mode: DirectorPathDrawMode | null) => void;
    setPathDrawPoints: (points: DirectorVec3[]) => void;
    /** 成片预演开关：进入时退出画线/四视图并落 CAM 取景（纯视口耦合，播放由调用方接）。 */
    setPreviewing: (previewing: boolean) => void;
    /** 掌镜开关：进入时强制 free 视图并清场（quad/画线/预演/选中）；退出时清准星态。 */
    setPiloting: (piloting: boolean) => void;
    setPilotHoveredObjectId: (id: string | null) => void;
    setPilotLockedObjectId: (id: string | null) => void;
    setPilotLockedPoint: (point: DirectorVec3 | null) => void;
    /** Enter 落帧成功回调里自增；仅作 HUD 计数展示。 */
    bumpPilotWaypointCount: () => void;
    setPlayhead: (time: number) => void;
    setPlaying: (playing: boolean) => void;
    setAutoKey: (autoKey: boolean) => void;
    setSequencerHeight: (height: number) => void;
    setSequencerVisible: (visible: boolean) => void;
    reset: () => void;
};

const initialState = {
    mode: DIRECTOR_DEFAULT_MODE,
    viewMode: DIRECTOR_DEFAULT_VIEW_MODE,
    selectedObjectId: null,
    selectedBone: null,
    selectedLightId: null,
    transformMode: "translate" as const,
    renderMode: "beauty" as const,
    displayMode: DIRECTOR_DEFAULT_DISPLAY_MODE,
    quadView: false,
    pip: false,
    pipOutlines: true,
    pipNameplates: true,
    pipAnchors: [],
    pathDrawMode: null,
    pathDrawPoints: [],
    previewing: false,
    piloting: false,
    pilotHoveredObjectId: null,
    pilotLockedObjectId: null,
    pilotLockedPoint: null,
    pilotWaypointCount: 0,
    playhead: 0,
    playing: false,
    autoKey: false,
    sequencerHeight: 300,
    sequencerVisible: true,
};

export const useDirectorWorkbenchStore = create<DirectorWorkbenchStore>((set) => ({
    ...initialState,
    // 任何重选都退出画线：轨道写入目标是「开始画时的选中物」，换选中会错轨。
    setSelectedObjectId: (selectedObjectId) => set({ selectedObjectId, selectedBone: null, selectedLightId: null, pathDrawMode: null, pathDrawPoints: [] }),
    setSelectedBone: (selectedBone) => set({ selectedBone }),
    setSelectedLightId: (selectedLightId) => set({ selectedLightId, selectedObjectId: null, selectedBone: null }),
    setMode: (mode) => set((state) => resolveDirectorModeTransition({ mode, playing: state.playing, autoKey: state.autoKey, renderMode: state.renderMode })),
    // 切单视图即退出四视图：viewMode 与 quadView 是同一「怎么看」决策的两个面，
    // 放在 store 层耦合，toolbar/quad 双击/快捷键任意入口都不会漏。
    // 切视图/开四视图同样退出画线：画线只在自由单视图的地面采样成立。
    // 预演期间手动切视图=主动回到调整态，previewing 一并退出（与画线清场同理）。
    setViewMode: (viewMode) => set({ viewMode, quadView: false, pathDrawMode: null, pathDrawPoints: [], previewing: false, piloting: false }),
    setTransformMode: (transformMode) => set({ transformMode }),
    // 夹在 store 层而不是只在 UI 层过滤：dock 与顶栏是两条路径，
    // 只挡其中一条迟早会漏（本轮就漏过一次：dock 的「骨骼视图」在摆场模式仍可点）。
    setRenderMode: (renderMode) => set((state) => (directorModeCapabilities(state.mode).renderModes.includes(renderMode) ? { renderMode } : {})),
    setDisplayMode: (displayMode) => set({ displayMode }),
    setQuadView: (quadView) => set(quadView ? { quadView, pathDrawMode: null, pathDrawPoints: [], previewing: false, piloting: false } : { quadView }),
    setPip: (pip) => set(pip ? { pip } : { pip, pipAnchors: [] }),
    setPipOutlines: (pipOutlines) => set({ pipOutlines }),
    setPipNameplates: (pipNameplates) => set(pipNameplates ? { pipNameplates } : { pipNameplates, pipAnchors: [] }),
    // 渲染层每帧产出锚点：坐标四舍五入后逐项等值比对，没变就不触发订阅者重渲染。
    setPipAnchors: (anchors) => set((state) => (pipAnchorsEqual(state.pipAnchors, anchors) ? {} : { pipAnchors: anchors })),
    setPathDrawMode: (pathDrawMode) => set({ pathDrawMode, pathDrawPoints: [] }),
    setPathDrawPoints: (pathDrawPoints) => set({ pathDrawPoints }),
    // 进入预演=放下编辑面：画线会话、四视图、gizmo 选中态全部清场；
    // 取景切 CAM + 自动播放；退出预演停播（看片态结束回到调整态）。
    setPreviewing: (previewing) => set(previewing ? { previewing, viewMode: "camera", quadView: false, pathDrawMode: null, pathDrawPoints: [], selectedBone: null, playing: true, piloting: false } : { previewing, playing: false }),
    // 掌镜=接管 free 相机的独占输入面：与画线/预演/四视图/选中互斥，进入时一并清场。
    setPiloting: (piloting) => set(piloting
        ? { piloting, viewMode: "free", quadView: false, pathDrawMode: null, pathDrawPoints: [], previewing: false, selectedObjectId: null, selectedLightId: null, selectedBone: null, playing: false, pilotHoveredObjectId: null, pilotLockedObjectId: null, pilotLockedPoint: null, pilotWaypointCount: 0 }
        : { piloting, pilotHoveredObjectId: null, pilotLockedObjectId: null, pilotLockedPoint: null }),
    bumpPilotWaypointCount: () => set((state) => ({ pilotWaypointCount: state.pilotWaypointCount + 1 })),
    setPilotHoveredObjectId: (pilotHoveredObjectId) => set({ pilotHoveredObjectId }),
    setPilotLockedObjectId: (pilotLockedObjectId) => set(pilotLockedObjectId ? { pilotLockedObjectId, pilotLockedPoint: null } : { pilotLockedObjectId }),
    setPilotLockedPoint: (pilotLockedPoint) => set(pilotLockedPoint ? { pilotLockedPoint, pilotLockedObjectId: null } : { pilotLockedPoint }),
    setPlayhead: (playhead) => set({ playhead }),
    setPlaying: (playing) => set({ playing }),
    setAutoKey: (autoKey) => set({ autoKey }),
    setSequencerHeight: (sequencerHeight) => set({ sequencerHeight: Math.max(180, Math.min(620, sequencerHeight)) }),
    setSequencerVisible: (sequencerVisible) => set({ sequencerVisible }),
    reset: () => set(initialState),
}));

function pipAnchorsEqual(left: DirectorPipAnchor[], right: DirectorPipAnchor[]): boolean {
    if (left.length !== right.length) return false;
    return left.every((item, index) => {
        const other = right[index];
        return other && item.id === other.id && item.name === other.name && item.x.toFixed(3) === other.x.toFixed(3) && item.y.toFixed(3) === other.y.toFixed(3);
    });
}

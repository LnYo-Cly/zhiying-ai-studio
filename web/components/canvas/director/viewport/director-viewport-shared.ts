import type { ComponentRef } from "react";
import type { OrbitControls } from "@react-three/drei";
import type { AnimationClip, PerspectiveCamera } from "three";

import type { DirectorDisplayMode } from "@/lib/zhiying/director/director-display-modes";
import type { DirectorPathDrawMode } from "@/lib/zhiying/director/director-path-draw";
import type { DirectorPipAnchor } from "@/lib/zhiying/director/director-pip";
import type { DirectorPlacementIntent, DirectorGroundPoint } from "@/lib/zhiying/director/director-placement";
import type { DirectorLoadSignal } from "@/lib/zhiying/director/director-recovery";
import type { CaptureContext } from "@/lib/zhiying/director/director-viewport-capture";
import type { DirectorQuat, DirectorRenderMode, DirectorRig, DirectorScene, DirectorTransform, DirectorVec3 } from "@/lib/zhiying/director/types";
import type { DirectorViewMode } from "@/lib/zhiying/director/director-view-modes";

export type DirectorOrbitControls = ComponentRef<typeof OrbitControls>;

export type DirectorViewportHandle = {
    capture: (mode: DirectorRenderMode) => Promise<Blob>;
    recordVideo: (duration: number, fps: number) => Promise<Blob>;
    /** 导出根组 → GLB blob；场景空或上下文不可用时抛错。 */
    exportGlb: () => Promise<Blob>;
    readCameraTransform: () => DirectorTransform | null;
    /** 只读放置意图。上下文不可用或从未产生合法点时返回空意图，绝不抛异常。 */
    readPlacementIntent: () => DirectorPlacementIntent;
    /** 把自由相机框取到目标点：改 freeCamera 与 orbit target，不写 DirectorScene。 */
    focusOn: (point: DirectorVec3, radius: number) => void;
};

export type DirectorViewportProps = {
    scene: DirectorScene;
    selectedObjectId: string | null;
    selectedBone: string | null;
    transformMode: "translate" | "rotate" | "scale";
    renderMode: DirectorRenderMode;
    playhead: number;
    /** 动画模式下显示演员与摄影机 Transform 关键帧形成的空间路径。 */
    showMotionPaths?: boolean;
    /** 取景模式。省略即自由视角，保持接线前的行为不变。 */
    viewMode?: DirectorViewMode;
    /** 提供该回调即在视口内渲染 3D/CAM 切换器；不提供则不显示，视口仍按 viewMode 取景。 */
    onViewModeChange?: (mode: DirectorViewMode) => void;
    /** 物件显示模式：诊断渲染视图（depth/normal/pose）激活时忽略。 */
    displayMode?: DirectorDisplayMode;
    /** 四视图布局：自由窗格交互 + 俯/正/右只读窗格；双击窗格经 onQuadPaneActivate 切单视图。 */
    quad?: boolean;
    onQuadPaneActivate?: (mode: DirectorViewMode) => void;
    /** 相机 PIP：右上角 16:9 inset 渲染当前 shot 摄影机取景；CAM/四视图下隐藏。 */
    pip?: boolean;
    /** PIP 内给全部网格画白色轮廓（inverted-hull 二次渲染）。 */
    pipOutlines?: boolean;
    /** PIP 内给可见 actor/character 投影姓名 chip（DOM 覆盖层，经 onPipAnchors 输出）。 */
    pipNameplates?: boolean;
    onPipAnchors?: (anchors: DirectorPipAnchor[]) => void;
    /** 成片预演：隐藏选中 gizmo/路径预览等编辑叠加层，纯看片。UI-only。 */
    previewing?: boolean;
    /** FPS 掌镜：pointer lock 接管自由相机；激活时 OrbitControls/选中交互让位。UI-only。 */
    piloting?: boolean;
    /** Enter 落机位轨迹点：掌镜控制器把当前相机快照抛给宿主写关键帧。 */
    onPilotRecord?: (snapshot: import("@/lib/zhiying/director/director-pilot").DirectorPilotSnapshot) => void;
    /** 轨道画法会话：非空时 OrbitControls/对象交互让位给地面采点。 */
    pathDraw?: { mode: DirectorPathDrawMode; points: DirectorVec3[] } | null;
    onPathDrawPoint?: (point: DirectorVec3) => void;
    onPathDrawFinish?: () => void;
    onPathDrawCancel?: () => void;
    onSelectObject: (id: string | null) => void;
    onSelectBone: (bone: string | null) => void;
    onObjectTransform: (id: string, from: DirectorTransform, to: DirectorTransform) => void;
    onBoneTransform: (id: string, bone: string, rotation: DirectorQuat) => void;
    onActorRigReady: (id: string, rig: DirectorRig, animations: AnimationClip[]) => void;
};

export type { CaptureContext };

// onViewModeChange 被显式排除：切换器活在 DOM 层，Canvas 子树只需要 viewMode 取值。
export type DirectorCanvasSurfaceProps = Omit<DirectorViewportProps, "onViewModeChange"> & {
    onCaptureContext: (context: CaptureContext) => void;
    onRelease: () => void;
    onContextLost: () => void;
    onContextRestored: () => void;
    onLoadStateChange: (id: string, signal: DirectorLoadSignal, retry: () => void) => void;
    onGroundPoint: (owner: HTMLCanvasElement, point: DirectorGroundPoint | null) => void;
    onOrbitControls: (controls: DirectorOrbitControls | null) => void;
    /** 注册自由相机实例，供 handle.focusOn 框取；卸载时以 null 回收。 */
    onFreeCamera: (camera: PerspectiveCamera | null) => void;
};

// Canvas 配置必须是稳定引用：inline literal 每次父级 render 都是新对象，
// context lost 的 dispatch 触发重渲染后 R3F 会 configure 并在失效 context 上
// 重建 WebGLRenderer，抛 getMaxPrecision / autoReset。稳定后 lost 只显示 notice。
export const directorCanvasGl = { antialias: true, preserveDrawingBuffer: true, alpha: false } as const;
export const directorCanvasCamera = { position: [4.8, 2.7, 6.8] as [number, number, number], fov: 50, near: 0.05, far: 500 } as const;
export const directorCanvasDpr: [number, number] = [1, 1.5];
// 自由视角固定环绕焦点：free 是独立观察相机，不跟随 shot 摄影机的 target 走，
// 否则切换镜头/摄影机会连带把用户正在环绕的焦点也悄悄挪走。
export const DIRECTOR_FREE_ORBIT_TARGET: DirectorVec3 = [0, 1, 0];

// 稳定空值：identity 不匹配时返回同一引用，避免下游 effect 依赖每次 render 都变化。
export const emptyAnimations: AnimationClip[] = [];
export const emptyRestRotations: Partial<Record<import("@/lib/zhiying/director/types").DirectorHumanoidBone, DirectorQuat>> = {};

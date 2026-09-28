import { useThree } from "@react-three/fiber";
import { GizmoHelper, GizmoViewport, Grid, Line, OrbitControls } from "@react-three/drei";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MeshBasicMaterial, MeshDepthMaterial, MeshNormalMaterial, OrthographicCamera, PerspectiveCamera, Plane, Quaternion, Raycaster, Vector2, Vector3, type Camera } from "three";

import { directorGroundPointAt, useDirectorPathDrawPointer } from "./use-director-path-draw";

import { applyClaySceneMaterials } from "@/lib/zhiying/director/director-clay-materials";
import { applyDirectorDisplayMode, DIRECTOR_DEFAULT_DISPLAY_MODE } from "@/lib/zhiying/director/director-display-modes";
import { directorQuadPaneAt, resolveDirectorQuadPanes } from "@/lib/zhiying/director/director-quad";
import { DirectorQuadRenderer } from "./director-quad-view";

import { installDirectorContextListeners, restoreDirectorCapture } from "@/lib/zhiying/director/director-recovery";
import { directorTransformPathLength, finiteDirectorTransformKeyframes, interpolateDirectorTransform } from "@/lib/zhiying/director/director-scene";
import { DIRECTOR_PIP_ASPECT } from "@/lib/zhiying/director/director-pip";
import { DIRECTOR_DEFAULT_VIEW_MODE, resolveDirectorEffectiveViewport, resolveDirectorOrthographicFraming, resolveDirectorViewFraming } from "@/lib/zhiying/director/director-view-modes";
import { directorEffectiveGroundOpacity } from "@/lib/zhiying/director/director-panorama";
import { DIRECTOR_EXPORT_ROOT_NAME, type CaptureContext } from "@/lib/zhiying/director/director-viewport-capture";
import type { DirectorObject, DirectorQuat } from "@/lib/zhiying/director/types";

import { DirectorOrthoCameraSync, DirectorShotCameraSync } from "./director-camera-sync";
import { DirectorObjectView } from "./director-object-view";
import { DirectorPilotController } from "./director-pilot-controller";
import { DirectorPanoramaBackground } from "./director-panorama-view";
import { DirectorPipRenderer } from "./director-pip-view";
import { DirectorLightView } from "./director-billboard";
import { directorCanvasCamera, DIRECTOR_FREE_ORBIT_TARGET, type DirectorCanvasSurfaceProps, type DirectorOrbitControls } from "./director-viewport-shared";

export function DirectorSceneContent({ scene, selectedObjectId, selectedBone, transformMode, renderMode, playhead, showMotionPaths = false, viewMode = DIRECTOR_DEFAULT_VIEW_MODE, displayMode = DIRECTOR_DEFAULT_DISPLAY_MODE, quad = false, pip = false, pipOutlines = true, pipNameplates = true, onPipAnchors, previewing = false, piloting = false, onPilotRecord, pathDraw = null, onPathDrawPoint, onPathDrawFinish, onPathDrawCancel, onSelectObject, onSelectBone, onObjectTransform, onBoneTransform, onActorRigReady, onCaptureContext, onRelease, onContextLost, onContextRestored, onLoadStateChange, onGroundPoint, onOrbitControls, onFreeCamera }: DirectorCanvasSurfaceProps) {
    const { gl, camera, scene: threeScene, invalidate, set, size, get } = useThree();
    const orbitRef = useRef<DirectorOrbitControls>(null);
    const [transforming, setTransforming] = useState(false);
    const displayClayRestoreRef = useRef<(() => void) | null>(null);
    // 三台相机各司其职、互不共享：free 只由 OrbitControls 驱动，CAM/正交只在各自模式下
    // 由取景数据接管。切换 viewMode 只挪动「谁是活动相机」这个指针，任何一台的内部状态
    // 都不会因为切换而被读写——这是「切换不丢失/不污染任一相机状态」的唯一来源。
    const [freeCamera] = useState(() => {
        const instance = new PerspectiveCamera(directorCanvasCamera.fov, 1, directorCanvasCamera.near, directorCanvasCamera.far);
        instance.position.set(...directorCanvasCamera.position);
        return instance;
    });
    const [camCamera] = useState(() => new PerspectiveCamera(directorCanvasCamera.fov, 1, directorCanvasCamera.near, directorCanvasCamera.far));
    const [orthoCamera] = useState(() => new OrthographicCamera(-1, 1, 1, -1, 0.05, 500));
    // PIP 专用机位相机：独立持有、aspect 恒 16:9，与 free/cam/ortho 互不污染。
    const [pipCamera] = useState(() => new PerspectiveCamera(directorCanvasCamera.fov, DIRECTOR_PIP_ASPECT, directorCanvasCamera.near, directorCanvasCamera.far));
    // CAM 与正交轴向的取景解算都是纯函数：mode 不匹配时各自返回 null，互不冲突。
    // 活动相机不直接看 viewMode：CAM 取景失败必须回落 free，否则会露出从未写入的 camCamera。
    const camFraming = resolveDirectorViewFraming({ scene, mode: viewMode, playhead });
    const orthoFraming = resolveDirectorOrthographicFraming({ scene, mode: viewMode });
    // 四视图下活动相机恒为 free：四窗格由 DirectorQuadRenderer 各自取景，
    // CAM/正交的单视图解算在 quad 里没有窗格可显示。
    const effectiveViewport = quad ? { camera: "free" as const, orbit: true } : resolveDirectorEffectiveViewport({ mode: viewMode, framing: camFraming });
    const actorMotionPaths = useMemo(() => showMotionPaths ? scene.objects.filter((object) => object.visible && (object.kind === "actor" || object.primitive === "character") && directorTransformPathLength(object.keyframes) > 0.001) : [], [scene.objects, showMotionPaths]);
    const cameraMotionPaths = useMemo(() => showMotionPaths ? scene.cameras.filter((item) => directorTransformPathLength(item.keyframes) > 0.001) : [], [scene.cameras, showMotionPaths]);
    const suspendDisplayMaterialOverride = useCallback(() => {
        const suspended = Boolean(displayClayRestoreRef.current);
        displayClayRestoreRef.current?.();
        displayClayRestoreRef.current = null;
        return () => {
            if (suspended) displayClayRestoreRef.current = applyClaySceneMaterials(threeScene);
        };
    }, [threeScene]);

    const readCaptureContext = useCallback((): CaptureContext => ({ gl, camera: camera as Camera, scene: threeScene, suspendDisplayMaterialOverride }), [camera, gl, suspendDisplayMaterialOverride, threeScene]);

    useEffect(() => {
        onCaptureContext(readCaptureContext());
    }, [onCaptureContext, readCaptureContext]);

    // 子树卸载（重试重建、boundary 捕获后 React 卸载）时同步释放：
    // 此后 captureContext 指向已销毁的 renderer，必须清空并打回不可用。
    // 单独 effect 且只依赖稳定的 onRelease，不会被 readCaptureContext 变化连带触发。
    useEffect(() => () => onRelease(), [onRelease]);

    // 上下文丢失/恢复监听绑定在 renderer 自己的 canvas 上，随 renderer 与重试精确摘除。
    useEffect(() => installDirectorContextListeners(gl.domElement, {
        onLost: onContextLost,
        // 恢复后 registered 会被置回 false，必须用当前 renderer 重新登记，
        // 否则 capture/record/readCameraTransform 会一直不可用。走与测试共用的序列 helper。
        onRestored: () => restoreDirectorCapture({
            readContext: readCaptureContext,
            onAvailability: onContextRestored,
            onRegister: onCaptureContext,
            invalidate,
        }),
    }), [gl, invalidate, onCaptureContext, onContextLost, onContextRestored, readCaptureContext]);

    /**
     * 地面拾取：renderer 自己的 canvas 上做 pointer 监听，再用真实 Raycaster 与
     * 世界 y=0 Plane 求交。不走 mesh onPointerMove（会被物体 stopPropagation 截断），
     * 也不做 DOM 像素伪换算；因此 pointer 悬停在物体上方时射线仍与地面相交。
     * 高频路径只写 ref，绝不 setState。
     */
    useEffect(() => {
        const canvasElement = gl.domElement;
        const raycaster = new Raycaster();
        const groundPlane = new Plane(new Vector3(0, 1, 0), 0);
        const hit = new Vector3();
        const ndc = new Vector2();

        const onPointerMove = (event: PointerEvent) => {
            const bounds = canvasElement.getBoundingClientRect();
            if (bounds.width <= 0 || bounds.height <= 0) return;
            const domX = event.clientX - bounds.left;
            const domY = event.clientY - bounds.top;
            const point = directorGroundPointAt(raycaster, groundPlane, ndc, hit, camera, domX, domY, bounds.width, bounds.height);
            if (point) onGroundPoint(canvasElement, point);
            // 四视图下环绕只在自由窗格生效：指针在其余窗格上时关闭 controls，
            // 回到自由窗格自动恢复——不需要指针捕获/拖动状态机。
            if (quad && orbitRef.current) {
                const freePane = directorQuadPaneAt(resolveDirectorQuadPanes(bounds.width, bounds.height), domX, domY);
                orbitRef.current.enabled = freePane?.id === "free";
            }
        };

        canvasElement.addEventListener("pointermove", onPointerMove, { passive: true });
        return () => {
            canvasElement.removeEventListener("pointermove", onPointerMove);
            // 这个 renderer 的 canvas 卸载后，它记录的地面点不得再被读到。
            onGroundPoint(canvasElement, null);
        };
    }, [camera, gl, onGroundPoint, quad]);

    /**
     * 轨道画法会话在独立 hook：拖画=按住采点、松开收尾；点绘=逐点点击、双击/Enter 完成、Esc 取消。
     * 会话期间 OrbitControls 已禁用（enabled 条件里加了 !pathDraw）。
     */
    useDirectorPathDrawPointer({ canvasElement: gl.domElement, camera, pathDraw, onPathDrawPoint, onPathDrawFinish, onPathDrawCancel });

    /**
     * 四视图输入重映射：R3F 事件射线只在自由窗格内计算 NDC，其余窗格把 pointer
     * 推到远点等效于 miss。TransformControls/对象点击/OrbitControls 之外的交互
     * 因此天然只在自由窗格生效，无需逐控件判断。
     */
    useEffect(() => {
        if (!quad) return;
        const previous = get().events.compute;
        const canvasElement = gl.domElement;
        set({
            events: {
                ...get().events,
                compute: (event, state) => {
                    const bounds = canvasElement.getBoundingClientRect();
                    const pane = directorQuadPaneAt(
                        resolveDirectorQuadPanes(bounds.width, bounds.height),
                        event.clientX - bounds.left,
                        event.clientY - bounds.top,
                    );
                    if (pane?.id !== "free") {
                        state.pointer.set(10, 10);
                        return;
                    }
                    state.pointer.set(((event.clientX - bounds.left - pane.x) / pane.width) * 2 - 1, -((event.clientY - bounds.top - pane.y) / pane.height) * 2 + 1);
                    state.raycaster.setFromCamera(state.pointer, state.camera);
                },
            },
        });
        return () => {
            set({ events: { ...get().events, compute: previous } });
        };
    }, [get, gl, quad, set]);

    // OrbitControls 的真实 target 只能从实例读；activeCamera.target 只是初始 prop。
    // 挂载期登记一次即可：drei 重建实例会连带重跑本 effect。
    useEffect(() => {
        onOrbitControls(orbitRef.current);
        return () => onOrbitControls(null);
    }, [onOrbitControls]);

    useEffect(() => {
        onFreeCamera(freeCamera);
        return () => onFreeCamera(null);
    }, [freeCamera, onFreeCamera]);

    // 场景背景由 DirectorPanoramaBackground 独占：有全景时写纹理/dome，无全景回退纯色。

    // 显示模式只叠加在可视化材质层：depth/normal/pose 诊断视图走 scene.overrideMaterial，
    // 叠上去会被整体换掉反而看不出，因此诊断视图激活时不应用（与 HUD 禁用一致）。
    useEffect(() => {
        if (renderMode !== "beauty" && renderMode !== "clay") return;
        if (displayMode === "solid") return;
        const restore = applyDirectorDisplayMode(threeScene, displayMode);
        invalidate();
        return () => {
            restore();
            invalidate();
        };
    }, [displayMode, invalidate, renderMode, scene.objects, threeScene]);

    useEffect(() => {
        const material = renderMode === "depth" ? new MeshDepthMaterial() : renderMode === "normal" ? new MeshNormalMaterial() : renderMode === "pose" ? new MeshBasicMaterial({ color: "#ffffff", wireframe: true }) : null;
        if (renderMode === "clay") displayClayRestoreRef.current = applyClaySceneMaterials(threeScene);
        threeScene.overrideMaterial = material;
        invalidate();
        return () => {
            if (threeScene.overrideMaterial === material) threeScene.overrideMaterial = null;
            displayClayRestoreRef.current?.();
            displayClayRestoreRef.current = null;
            material?.dispose();
        };
    }, [invalidate, renderMode, scene.objects, threeScene]);

    // 透视相机（free/CAM）的宽高比随容器尺寸变化；正交相机的半范围在自己的同步 effect 里
    // 按水平/竖直跨度与 aspect 同时拟合，这里只负责两台透视相机的 aspect + 投影矩阵。
    useEffect(() => {
        const aspect = size.width / Math.max(size.height, 1);
        freeCamera.aspect = aspect;
        freeCamera.updateProjectionMatrix();
        camCamera.aspect = aspect;
        camCamera.updateProjectionMatrix();
        invalidate();
    }, [camCamera, freeCamera, invalidate, size]);

    // 唯一决定「视口活动相机是谁」的入口：只挪动 state.camera 指针，从不读写另外两台
    // 相机对象的内部状态——这是「切换模式互不污染」的保证来源。
    // CAM 无合法取景时指针指向 freeCamera，取景恢复后再指回 camCamera。
    useEffect(() => {
        const next = effectiveViewport.camera === "orthographic" ? orthoCamera : effectiveViewport.camera === "camera" ? camCamera : freeCamera;
        set({ camera: next });
        invalidate();
    }, [camCamera, effectiveViewport.camera, freeCamera, invalidate, orthoCamera, set]);

    return (
        <>
            {/* CAM 与正交轴向的取景各自独立同步到专属相机对象，互不干扰；free 完全交给
                下面的 OrbitControls，这里不对它做任何写入。 */}
            <DirectorShotCameraSync camera={camCamera} framing={camFraming} />
            <DirectorOrthoCameraSync camera={orthoCamera} framing={orthoFraming} aspect={size.width / Math.max(size.height, 1)} />
            <ambientLight intensity={scene.environmentIntensity * 0.35} />
            <DirectorPanoramaBackground backgroundColor={scene.background} panorama={scene.panorama} invalidate={invalidate} />
            {scene.lights.filter((light) => light.visible !== false).map((light) => <DirectorLightView key={light.id} light={light} />)}
            {scene.gridVisible ? <Grid position={[0, 0, 0]} infiniteGrid fadeDistance={40} fadeStrength={5} cellSize={0.5} sectionSize={5} cellColor="#8f99a3" sectionColor="#626d77" /> : null}
            {/* 导出根组：GLB 只打包这里面的内容——场景对象+地面，不含 grid/路径线/gizmo。 */}
            <group name={DIRECTOR_EXPORT_ROOT_NAME}>
                <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, -0.012, 0]}>
                    <planeGeometry args={[120, 120]} />
                    {/* 有全景时地面压到 0.1：半透明让 backdrop 下半球透出来（fork 同款语义）。 */}
                    <meshStandardMaterial color="#aeb7bf" roughness={0.92} transparent={Boolean(scene.panorama)} opacity={directorEffectiveGroundOpacity(1, Boolean(scene.panorama))} />
                </mesh>
                {scene.objects.filter((item) => item.visible).map((object) => (
                <DirectorObjectView
                    key={object.id}
                    object={object}
                    collisionScene={scene}
                    selected={selectedObjectId === object.id && !pathDraw && !previewing && !piloting}
                    selectedBone={selectedObjectId === object.id ? selectedBone : null}
                    transformMode={transformMode}
                    playhead={playhead}
                    onSelect={() => onSelectObject(object.id)}
                    onSelectBone={(bone) => { onSelectObject(object.id); onSelectBone(bone); }}
                    onTransforming={setTransforming}
                    onTransform={(from, to) => onObjectTransform(object.id, from, to)}
                    onBoneTransform={(bone, rotation) => onBoneTransform(object.id, bone, rotation)}
                    onActorRigReady={(rig, animations) => onActorRigReady(object.id, rig, animations)}
                    onLoadStateChange={onLoadStateChange}
                />
                ))}
            </group>
            {/* 运动路径与画线预览是编辑叠加层：成片预演时全部藏起，画面即所见成片。 */}
            {!previewing ? actorMotionPaths.map((object) => <DirectorTransformPath key={`actor-path-${object.id}`} keyframes={object.keyframes} playhead={playhead} color="#61d2ad" />) : null}
            {!previewing ? cameraMotionPaths.map((item) => <DirectorTransformPath key={`camera-path-${item.id}`} keyframes={item.keyframes} playhead={playhead} color="#78a9ff" />) : null}
            {/* 只有有效 free 回落允许环绕：drei 只在 enabled 时调 controls.update()，CAM/正交下这是
                真正的锁定，不会有 controls 每帧把相机拽回自己 target 的回写竞争。
                camera 显式绑定 freeCamera：即使 state.camera 当前指向别的相机，也绝不会
                被这份环绕状态误伤。CAM 取景失败时 orbit 打开，用已有的自由视角，不改场景。 */}
            <OrbitControls ref={orbitRef} makeDefault camera={freeCamera} enabled={!transforming && !pathDraw && !piloting && effectiveViewport.orbit} target={DIRECTOR_FREE_ORBIT_TARGET} minDistance={0.6} maxDistance={80} />
            {/* 掌镜接管 free 相机：pointer lock + WASD/QE 位移 + 锁定环绕；与 Orbit 互斥。 */}
            {piloting && onPilotRecord ? <DirectorPilotController active camera={freeCamera} scene={scene} onRecord={onPilotRecord} /> : null}
            {pathDraw && pathDraw.points.length && !previewing ? <DirectorPathDrawPreview points={pathDraw.points} /> : null}
            {/* 四视图与罗盘互斥挂载：GizmoHelper 以 takeover render 画主场景+罗盘，
                quad 接管时它的整幅渲染会把四窗格盖掉；成片预演时罗盘同样藏起。 */}
            {quad ? (
                <DirectorQuadRenderer scene={scene} freeCamera={freeCamera} />
            ) : (
                <>
                    {!previewing ? <GizmoHelper alignment="bottom-right" margin={[64, 64]} renderPriority={1}>
                        <GizmoViewport axisColors={["#e35b5b", "#5bbd6a", "#4d7de0"]} labelColor="#f5f7fa" />
                    </GizmoHelper> : null}
                    {/* PIP 只在「视口本身不是机位」时有意义：CAM 下视口==shot 相机，PIP 冗余。 */}
                    {pip && viewMode !== "camera" ? <DirectorPipRenderer scene={scene} playhead={playhead} pipCamera={pipCamera} outlines={pipOutlines} nameplates={pipNameplates} onAnchors={onPipAnchors} /> : null}
                </>
            )}
        </>
    );
}

/** 画线会话的实时预览：已采地面点连成线 + 点标记，抬起/确认后才落成关键帧。 */
function DirectorPathDrawPreview({ points }: { points: [number, number, number][] }) {
    return <group>
        {points.length >= 2 ? <Line points={points} color="#f0d36a" lineWidth={2} dashed dashSize={0.12} gapSize={0.06} /> : null}
        {points.map((point, index) => <mesh key={`${index}-${point.join("-")}`} position={point}>
            <sphereGeometry args={[0.06, 10, 8]} />
            <meshBasicMaterial color={index === 0 ? "#61d2ad" : "#f0d36a"} />
        </mesh>)}
    </group>;
}

/** 起点、终点、路径点、方向与当前进度共用一条 Transform 关键帧路径。 */
function DirectorTransformPath({ keyframes, playhead, color }: { keyframes: DirectorObject["keyframes"]; playhead: number; color: string }) {
    const sorted = useMemo(() => finiteDirectorTransformKeyframes(keyframes).toSorted((left, right) => left.time - right.time), [keyframes]);
    const points = useMemo(() => sorted.map((keyframe) => keyframe.transform.position), [sorted]);
    const current = interpolateDirectorTransform(sorted[0].transform, sorted, playhead).position;
    const previous = points[points.length - 2];
    const end = points[points.length - 1];
    const direction = useMemo(() => {
        const vector = new Vector3(...end).sub(new Vector3(...previous));
        if (vector.lengthSq() < 1e-8) return [0, 0, 0, 1] as DirectorQuat;
        return new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), vector.normalize()).toArray() as DirectorQuat;
    }, [end, previous]);

    return <group>
        <Line points={points} color={color} lineWidth={2} />
        {points.map((point, index) => <mesh key={`${index}-${point.join("-")}`} position={point}>
            <sphereGeometry args={[index === 0 || index === points.length - 1 ? 0.11 : 0.075, 10, 8]} />
            <meshBasicMaterial color={index === 0 ? "#61d2ad" : index === points.length - 1 ? "#f08b6a" : color} />
        </mesh>)}
        <mesh position={end} quaternion={direction}>
            <coneGeometry args={[0.1, 0.28, 10]} />
            <meshBasicMaterial color={color} />
        </mesh>
        <mesh position={current}>
            <sphereGeometry args={[0.14, 12, 8]} />
            <meshBasicMaterial color="#f0d36a" />
        </mesh>
    </group>;
}

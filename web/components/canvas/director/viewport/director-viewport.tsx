import { Canvas } from "@react-three/fiber";
import { Component, forwardRef, memo, Suspense, useCallback, useEffect, useImperativeHandle, useReducer, useRef, useState, type ReactNode } from "react";
import type { PerspectiveCamera } from "three";

import { directorQuadPaneAt, resolveDirectorQuadPanes } from "@/lib/zhiying/director/director-quad";

import { emptyDirectorPlacementIntent, finiteDirectorGroundPoint, type DirectorGroundPoint } from "@/lib/zhiying/director/director-placement";
import { recordDirectorDiagnostic } from "@/lib/zhiying/director/director-diagnostics-recorder";
import { directorCaptureInitial, directorCaptureUsable, reduceDirectorCapture, releaseDirectorCapture, upsertDirectorFailedLoad, type DirectorFailedLoads, type DirectorLoadSignal } from "@/lib/zhiying/director/director-recovery";
import { captureFrame, exportSceneGlb, recordCanvas, type CaptureContext } from "@/lib/zhiying/director/director-viewport-capture";
import { DIRECTOR_DEFAULT_VIEW_MODE } from "@/lib/zhiying/director/director-view-modes";
import type { DirectorTransform } from "@/lib/zhiying/director/types";
import { DirectorViewToolbar } from "@/components/canvas/director/director-view-toolbar";

import { DirectorSceneContent } from "./director-scene-content";
import { directorCanvasCamera, directorCanvasDpr, directorCanvasGl, type DirectorCanvasSurfaceProps, type DirectorOrbitControls, type DirectorViewportHandle, type DirectorViewportProps } from "./director-viewport-shared";

export type { DirectorOrbitControls, DirectorViewportHandle, DirectorViewportProps };

export const DirectorViewport = forwardRef<DirectorViewportHandle, DirectorViewportProps>(function DirectorViewport(props, ref) {
    // onViewModeChange 只服务 DOM 层的切换器，绝不进 Canvas 子树：它的身份每次父级
    // render 都可能变化，穿透到 memo 化的 Canvas 会触发 configure 重建 renderer。
    // onQuadPaneActivate 同样留在 DOM 层（窗格双击/标签在 Canvas 之外），不进 Canvas 子树。
    const { onViewModeChange, onQuadPaneActivate, ...sceneProps } = props;
    const captureContext = useRef<CaptureContext | null>(null);
    // 地面点连同 owner canvas 一起记录：owner 不是当前 renderer 的 canvas 就是陈旧值。
    const groundRef = useRef<{ owner: HTMLCanvasElement; point: DirectorGroundPoint } | null>(null);
    const orbitControlsRef = useRef<DirectorOrbitControls | null>(null);
    const freeCameraRef = useRef<PerspectiveCamera | null>(null);
    /** pointermove 高频路径只写 ref，不触发 render；清空只允许由该点的 owner 发起。 */
    const onGroundPoint = useCallback((owner: HTMLCanvasElement, point: DirectorGroundPoint | null) => {
        if (point) {
            groundRef.current = { owner, point };
            return;
        }
        if (groundRef.current?.owner === owner) groundRef.current = null;
    }, []);
    const onOrbitControls = useCallback((controls: DirectorOrbitControls | null) => {
        orbitControlsRef.current = controls;
    }, []);
    const onFreeCamera = useCallback((instance: PerspectiveCamera | null) => {
        freeCameraRef.current = instance;
    }, []);
    // retryKey 变化会真正重建 Canvas 与 ErrorBoundary，而不是只换文案。
    const [retryKey, setRetryKey] = useState(0);
    // capture 可用性：上下文丢失期间不得再使用失效 renderer；恢复后需重新登记。
    const [capture, dispatchCapture] = useReducer(reduceDirectorCapture, directorCaptureInitial);
    const captureRef = useRef(capture);
    captureRef.current = capture;
    // 加载失败的对象 id -> 该对象自己的 retry；Canvas 内部无法呈现可操作提示，统一提到 DOM 层。
    const [failedLoads, setFailedLoads] = useState<DirectorFailedLoads>({});
    const onCaptureContext = useCallback((context: CaptureContext) => {
        captureContext.current = context;
        dispatchCapture("register");
    }, []);
    /** 子树卸载 / boundary 捕获：清掉指向已销毁 renderer 的引用并打回不可用。 */
    const releaseCapture = useCallback(() => {
        releaseDirectorCapture({
            clearContext: () => {
                captureContext.current = null;
            },
            onAvailability: dispatchCapture,
        });
        // 地面点与 controls 都属于已销毁的 renderer，必须一并作废。
        groundRef.current = null;
        orbitControlsRef.current = null;
    }, []);
    const retry = useCallback(() => {
        releaseCapture();
        setFailedLoads({});
        setRetryKey((value) => value + 1);
    }, [releaseCapture]);
    const onLoadStateChange = useCallback((id: string, signal: DirectorLoadSignal, retryLoad: () => void) => {
        setFailedLoads((current) => upsertDirectorFailedLoad(current, id, signal, retryLoad));
    }, []);
    // 稳定引用：否则新的监听 effect 会在每次父级 render 时摘除重装。
    const onContextLost = useCallback(() => {
        // 上下文丢失后相机与射线结果都不可信，旧地面点必须作废，恢复后需重新移动 pointer。
        groundRef.current = null;
        recordDirectorDiagnostic("DIRECTOR_VIEWPORT_CONTEXT_LOST");
        dispatchCapture("lost");
    }, []);
    const onContextRestored = useCallback(() => {
        recordDirectorDiagnostic("DIRECTOR_VIEWPORT_CONTEXT_RESTORED");
        dispatchCapture("restored");
    }, []);
    const failedIds = Object.keys(failedLoads);
    // 上下文失效时 renderer 不可用：capture/record/readCamera 必须明确失败而不是画出脏帧。
    const usableContext = () => {
        if (!directorCaptureUsable(captureRef.current)) return null;
        return captureContext.current;
    };
    useImperativeHandle(ref, () => ({
        capture: (mode) => captureFrame(usableContext(), mode),
        recordVideo: (duration, fps) => recordCanvas(usableContext(), duration, fps),
        exportGlb: () => exportSceneGlb(usableContext()),
        readCameraTransform: () => {
            const camera = usableContext()?.camera;
            return camera ? { position: camera.position.toArray() as DirectorTransform["position"], rotation: [camera.rotation.x, camera.rotation.y, camera.rotation.z], scale: [1, 1, 1] } : null;
        },
        readPlacementIntent: () => {
            const context = usableContext();
            if (!context) return emptyDirectorPlacementIntent;
            // owner 校验：上下文重建后，旧 renderer canvas 记录的点一律不采用。
            const tracked = groundRef.current;
            const pointer = tracked && tracked.owner === context.gl.domElement ? tracked.point : null;
            // 读实例当前 target，而不是 activeCamera.target prop；投影到 y=0 即取 x/z。
            const target = orbitControlsRef.current?.target;
            return { pointer, orbitTarget: finiteDirectorGroundPoint(target?.x, target?.z) };
        },
        focusOn: (point, radius) => {
            const freeCamera = freeCameraRef.current;
            const controls = orbitControlsRef.current;
            if (!freeCamera || !controls || ![...point, radius].every(Number.isFinite) || radius <= 0) return;
            // 保持当前视线方向，把相机拉到包住目标的距离——不重置朝向，聚焦后视角不跳变。
            const distance = Math.max(1.2, radius * 2.4);
            const direction = freeCamera.position.clone().sub(controls.target).normalize();
            if (direction.lengthSq() < 1e-6) direction.set(0.6, 0.45, 0.65);
            controls.target.set(point[0], point[1], point[2]);
            freeCamera.position.copy(controls.target.clone().add(direction.multiplyScalar(distance)));
            controls.update();
        },
    }), []);

    return (
        // data-renderer-ready 直接来自 directorCaptureUsable：capture context 已登记且未 lost。
        // 这是真实就绪信号，供 E2E 在触发 context loss 前确定监听器已安装。
        <div className="director-viewport-shell" data-renderer-ready={directorCaptureUsable(capture) ? "true" : "false"}>
            <DirectorViewportErrorBoundary key={`boundary-${retryKey}`} onRelease={releaseCapture} onRetry={retry}>
                <DirectorCanvasSurface
                    key={`canvas-${retryKey}`}
                    {...sceneProps}
                    onCaptureContext={onCaptureContext}
                    onRelease={releaseCapture}
                    onContextLost={onContextLost}
                    onContextRestored={onContextRestored}
                    onLoadStateChange={onLoadStateChange}
                    onGroundPoint={onGroundPoint}
                    onOrbitControls={onOrbitControls}
                    onFreeCamera={onFreeCamera}
                />
            </DirectorViewportErrorBoundary>
            {/* 取景切换是纯视口状态：放在 DOM 层，不随 Canvas 重建而丢失。 */}
            {onViewModeChange ? <DirectorViewToolbar viewMode={props.viewMode ?? DIRECTOR_DEFAULT_VIEW_MODE} onViewModeChange={onViewModeChange} /> : null}
            {sceneProps.quad ? (
                <DirectorQuadOverlay onActivate={onQuadPaneActivate} />
            ) : null}
            {capture.contextLost ? (
                <DirectorViewportNotice
                    title="3D 显示上下文已丢失"
                    description="浏览器回收了 WebGL 上下文。等待自动恢复，或立即重建视口。"
                    actionLabel="重建 3D 视口"
                    onAction={retry}
                />
            ) : null}
            {!capture.contextLost && failedIds.length ? (
                <DirectorViewportNotice
                    variant="corner"
                    title={`${failedIds.length} 个 3D 模型加载失败`}
                    description="已用占位人偶继续显示场景。可能是网络或模型地址不可用，重试将重新加载。"
                    actionLabel="重试加载"
                    onAction={() => {
                        // 重试触发新的 load generation，旧的晚到回调会被忽略并释放资源。
                        Object.values(failedLoads).forEach((retryLoad) => retryLoad());
                        setFailedLoads({});
                    }}
                />
            ) : null}
        </div>
    );
});

const DirectorCanvasSurface = memo(function DirectorCanvasSurface(props: DirectorCanvasSurfaceProps) {
    const { onCaptureContext, onRelease, onContextLost, onContextRestored, onLoadStateChange, onGroundPoint, onOrbitControls, onFreeCamera, ...sceneProps } = props;
    const onSelectObject = sceneProps.onSelectObject;
    const onPointerMissed = useCallback(() => onSelectObject(null), [onSelectObject]);

    return (
        <Canvas
            shadows
            frameloop="demand"
            dpr={directorCanvasDpr}
            camera={directorCanvasCamera}
            gl={directorCanvasGl}
            onPointerMissed={onPointerMissed}
        >
            <Suspense fallback={null}>
                <DirectorSceneContent
                    {...sceneProps}
                    onCaptureContext={onCaptureContext}
                    onRelease={onRelease}
                    onContextLost={onContextLost}
                    onContextRestored={onContextRestored}
                    onLoadStateChange={onLoadStateChange}
                    onGroundPoint={onGroundPoint}
                    onOrbitControls={onOrbitControls}
                    onFreeCamera={onFreeCamera}
                />
            </Suspense>
        </Canvas>
    );
});

/**
 * 四视图 DOM 覆盖层：标签与窗格分隔线。双击由父壳级监听处理（不挡 Canvas 输入）——
 * 覆盖层本身 pointer-events:none，双击命中测试换算 DOM 坐标落到哪个窗格，
 * 回传该窗格对应的单视图模式由宿主切换。
 */
function DirectorQuadOverlay({ onActivate }: { onActivate?: (mode: import("@/lib/zhiying/director/director-view-modes").DirectorViewMode) => void }) {
    const shellRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        const shell = shellRef.current?.parentElement;
        if (!shell || !onActivate) return;
        const onDoubleClick = (event: MouseEvent) => {
            const bounds = shell.getBoundingClientRect();
            const pane = directorQuadPaneAt(
                resolveDirectorQuadPanes(bounds.width, bounds.height),
                event.clientX - bounds.left,
                event.clientY - bounds.top,
            );
            if (pane) onActivate(pane.viewMode);
        };
        shell.addEventListener("dblclick", onDoubleClick);
        return () => shell.removeEventListener("dblclick", onDoubleClick);
    }, [onActivate]);

    return (
        <div ref={shellRef} className="director-quad-overlay" aria-hidden="true">
            <div className="director-quad-divider director-quad-divider--h" />
            <div className="director-quad-divider director-quad-divider--v" />
            <span className="director-quad-label" style={{ top: 8, left: 10 }}>自由</span>
            <span className="director-quad-label" style={{ top: 8, right: 10 }}>俯视</span>
            <span className="director-quad-label" style={{ bottom: 8, left: 10 }}>正视</span>
            <span className="director-quad-label" style={{ bottom: 8, right: 10 }}>右视</span>
        </div>
    );
}

/** 本地失败隔离：3D 视口异常只替换视口本身，不影响画布/项目其余部分。 */
class DirectorViewportErrorBoundary extends Component<{ children: ReactNode; onRelease: () => void; onRetry: () => void }, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch() {
        // 只记录稳定错误码：原始 error / componentStack 可能带素材 URL 或正文，不落日志。
        recordDirectorDiagnostic("DIRECTOR_VIEWPORT_RENDER_FAILED");
        // 子树已被 React 卸载，capture context 指向已销毁的 renderer，必须同步释放。
        this.props.onRelease();
    }

    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <DirectorViewportNotice
                title="3D 视口渲染失败"
                description="导演台其余面板仍可使用。可重试重建视口；若持续失败请检查显卡驱动或浏览器 WebGL 支持。"
                actionLabel="重试 3D 视口"
                onAction={() => {
                    this.setState({ failed: false });
                    this.props.onRetry();
                }}
            />
        );
    }
}

function DirectorViewportNotice({ title, description, actionLabel, onAction, variant = "cover" }: { title: string; description: string; actionLabel: string; onAction: () => void; variant?: "cover" | "corner" }) {
    return (
        <div className={`director-viewport-notice ${variant === "corner" ? "is-corner" : "is-cover"}`} role="alert">
            <div className="director-viewport-notice-title">{title}</div>
            <p className="director-viewport-notice-text">{description}</p>
            <button type="button" className="director-viewport-notice-action" onClick={onAction}>{actionLabel}</button>
        </div>
    );
}

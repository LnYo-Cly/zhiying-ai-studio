import { DIRECTOR_DISPLAY_MODES } from "@/lib/zhiying/director/director-display-modes";
import type { DirectorPathDrawMode } from "@/lib/zhiying/director/director-path-draw";
import { releaseDirectorFocusAfterPointer } from "@/lib/zhiying/director/director-shortcuts";
import { useDirectorWorkbenchStore } from "./workbench-store";

/**
 * 视口左缘 HUD（updream 对齐面）：变换快捷键位（W/E/R/Q）、聚焦（F）、
 * 四视图开关、物件显示模式（实体/半透/全灰）。
 *
 * 与底部 dock 的分工：dock 是「改内容」（添加、渲染视图、对齐摄影机），
 * HUD 是「怎么看 + 变换抓什么」——快捷键位的可视化，不是第二套工具。
 * 状态直接订阅 workbench store（HUD 是 workbench 级 UI，不必层层透传）。
 * 诊断渲染视图（depth/normal/pose）下显示模式组禁用：材质叠加会被覆写视图盖掉。
 */

const TRANSFORM_ITEMS: Array<{ mode: "translate" | "rotate" | "scale"; key: string; label: string; hint: string }> = [
    { mode: "translate", key: "W", label: "移动", hint: "移动选中对象 (W)" },
    { mode: "rotate", key: "E", label: "旋转", hint: "旋转选中对象 (E)" },
    { mode: "scale", key: "R", label: "缩放", hint: "缩放选中对象 (R)" },
];

const hudButtonClass = "inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] text-[11px] font-semibold tracking-wide transition-colors hover:bg-[var(--director-control-hover)] hover:text-[var(--director-dock-fg-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] motion-reduce:transition-none";
const hudActiveStyle = { background: "var(--director-dock-active-surface)", color: "var(--director-dock-fg-strong)" } as const;

export function DirectorViewportHud({ onFocus, onStartPathDraw }: { onFocus: () => boolean; onStartPathDraw?: (mode: DirectorPathDrawMode) => void }) {
    const transformMode = useDirectorWorkbenchStore((state) => state.transformMode);
    const displayMode = useDirectorWorkbenchStore((state) => state.displayMode);
    const quadView = useDirectorWorkbenchStore((state) => state.quadView);
    const pip = useDirectorWorkbenchStore((state) => state.pip);
    const renderMode = useDirectorWorkbenchStore((state) => state.renderMode);
    const selectedObjectId = useDirectorWorkbenchStore((state) => state.selectedObjectId);
    const setTransformMode = useDirectorWorkbenchStore((state) => state.setTransformMode);
    const setDisplayMode = useDirectorWorkbenchStore((state) => state.setDisplayMode);
    const setQuadView = useDirectorWorkbenchStore((state) => state.setQuadView);
    const setPip = useDirectorWorkbenchStore((state) => state.setPip);
    const setSelectedObjectId = useDirectorWorkbenchStore((state) => state.setSelectedObjectId);
    const setSelectedLightId = useDirectorWorkbenchStore((state) => state.setSelectedLightId);
    const setSelectedBone = useDirectorWorkbenchStore((state) => state.setSelectedBone);
    const pathDrawMode = useDirectorWorkbenchStore((state) => state.pathDrawMode);
    const viewMode = useDirectorWorkbenchStore((state) => state.viewMode);
    const setPathDrawMode = useDirectorWorkbenchStore((state) => state.setPathDrawMode);
    const previewing = useDirectorWorkbenchStore((state) => state.previewing);
    const piloting = useDirectorWorkbenchStore((state) => state.piloting);
    const setPiloting = useDirectorWorkbenchStore((state) => state.setPiloting);

    // 诊断视图激活时覆写材质会盖掉显示模式：按钮禁用而不是点了没反应。
    const displayDisabled = renderMode === "depth" || renderMode === "normal" || renderMode === "pose";
    // 画线只在自由单视图成立：CAM 机位锁定、四视图输入重映射都会让地面采点失真。
    const drawDisabled = !selectedObjectId || quadView || viewMode !== "free";

    // 掌镜期间整条 HUD 让位给 PilotHud 覆盖层：pointer lock 下也点不到这些按钮。
    if (piloting) return null;

    return (
        <div
            role="group"
            aria-label="视口操作"
            className="absolute left-3 top-1/2 z-10 flex -translate-y-1/2 flex-col items-center gap-1 rounded-[var(--radius-lg)] border p-1 shadow-xl backdrop-blur"
            style={{ borderColor: "var(--director-sequencer-border)", background: "var(--director-dock-surface)", color: "var(--director-dock-fg)" }}
        >
            {/* 成片预演=看片态：变换位/选择释放/轨道画法整组隐藏，只留视图类控件。 */}
            {!previewing ? TRANSFORM_ITEMS.map((item) => (
                <button
                    key={item.mode}
                    type="button"
                    aria-pressed={transformMode === item.mode}
                    aria-label={item.hint}
                    title={item.hint}
                    className={hudButtonClass}
                    style={transformMode === item.mode ? hudActiveStyle : undefined}
                    onClick={(event) => {
                        setTransformMode(item.mode);
                        releaseDirectorFocusAfterPointer(event);
                    }}
                >
                    {item.key}
                </button>
            )) : null}
            {/* updream 的 Q 是「选择」工具位：等价语义是释放变换手柄（清选择）。 */}
            {!previewing ? <button
                type="button"
                aria-label="选择/释放 (Q)"
                title="选择/释放：清除选中，回到纯观察 (Q)"
                className={hudButtonClass}
                onClick={(event) => {
                    setSelectedObjectId(null);
                    setSelectedLightId(null);
                    setSelectedBone(null);
                    releaseDirectorFocusAfterPointer(event);
                }}
            >
                Q
            </button> : null}
            <div className="my-0.5 h-px w-5" style={{ background: "var(--director-sequencer-border)" }} />
            <button
                type="button"
                aria-label={selectedObjectId ? "聚焦选中对象 (F)" : "聚焦场景 (F)"}
                title={selectedObjectId ? "聚焦选中对象 (F)" : "聚焦场景原点 (F)"}
                className={hudButtonClass}
                onClick={(event) => {
                    onFocus();
                    releaseDirectorFocusAfterPointer(event);
                }}
            >
                F
            </button>
            <button
                type="button"
                aria-pressed={quadView}
                aria-label="四视图"
                title="四视图：自由/俯/正/右四窗格，双击窗格切单视图"
                className={hudButtonClass}
                style={quadView ? hudActiveStyle : undefined}
                onClick={(event) => {
                    setQuadView(!quadView);
                    releaseDirectorFocusAfterPointer(event);
                }}
            >
                田
            </button>
            <button
                type="button"
                aria-pressed={pip}
                aria-label="机位监视器"
                title="机位监视器 (P)：右上角 16:9 浮窗实时预览当前镜头取景；CAM/四视图下隐藏"
                className="inline-flex h-7 items-center justify-center rounded-[var(--radius-md)] px-1.5 text-[11px] font-semibold tracking-wide transition-colors hover:bg-[var(--director-control-hover)] hover:text-[var(--director-dock-fg-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] motion-reduce:transition-none"
                style={pip ? hudActiveStyle : undefined}
                onClick={(event) => {
                    setPip(!pip);
                    releaseDirectorFocusAfterPointer(event);
                }}
            >
                PIP
            </button>
            {/* FPS 掌镜（fork CameraPilot 语义）：pointer lock 接管自由相机驾驶机位。 */}
            {!previewing ? <button
                type="button"
                aria-label="掌镜模式"
                title="掌镜模式：进入第一人称机位驾驶——WASD 平移/QE 升降/鼠标转向/滚轮变焦/F 锁定/Enter 记录/Esc 退出"
                className={hudButtonClass}
                onClick={(event) => {
                    setPiloting(true);
                    releaseDirectorFocusAfterPointer(event);
                }}
            >
                掌
            </button> : null}
            {/* updream 轨道画法：拖画（按住画线）与点绘（逐点点击），需先选中对象。 */}
            {!previewing ? ([["drag", "拖"], ["click", "点"]] as Array<[DirectorPathDrawMode, string]>).map(([mode, label]) => (
                <button
                    key={mode}
                    type="button"
                    disabled={drawDisabled && pathDrawMode !== mode}
                    aria-pressed={pathDrawMode === mode}
                    aria-label={mode === "drag" ? "拖画轨道" : "点绘轨道"}
                    title={drawDisabled && pathDrawMode !== mode ? "先在自由视图选中一个对象" : mode === "drag" ? "拖画轨道：按住左键在地面画线，松开生成路径关键帧" : "点绘轨道：逐点点击地面，双击/Enter 完成，Esc 取消"}
                    className={`${hudButtonClass} disabled:cursor-not-allowed disabled:opacity-40`}
                    style={pathDrawMode === mode ? hudActiveStyle : undefined}
                    onClick={(event) => {
                        if (pathDrawMode === mode) setPathDrawMode(null);
                        else onStartPathDraw?.(mode);
                        releaseDirectorFocusAfterPointer(event);
                    }}
                >
                    {label}
                </button>
            )) : null}
            <div className="my-0.5 h-px w-5" style={{ background: "var(--director-sequencer-border)" }} />
            <div role="group" aria-label="显示模式" className="flex flex-col items-center gap-0.5">
                {DIRECTOR_DISPLAY_MODES.map((item) => (
                    <button
                        key={item.mode}
                        type="button"
                        disabled={displayDisabled}
                        aria-pressed={displayMode === item.mode}
                        aria-label={`${item.label}：${item.hint}`}
                        title={displayDisabled ? "诊断渲染视图下显示模式不生效" : item.hint}
                        className="inline-flex h-7 items-center justify-center rounded-[var(--radius-md)] px-1.5 text-[11px] font-medium transition-colors enabled:hover:bg-[var(--director-control-hover)] enabled:hover:text-[var(--director-dock-fg-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none"
                        style={displayMode === item.mode && !displayDisabled ? hudActiveStyle : undefined}
                        onClick={(event) => {
                            setDisplayMode(item.mode);
                            releaseDirectorFocusAfterPointer(event);
                        }}
                    >
                        {item.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

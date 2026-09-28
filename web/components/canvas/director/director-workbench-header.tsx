import { Lightbulb, LoaderCircle, Redo2, RotateCcw, Save, Undo2, Video, X } from "lucide-react";

import { DIRECTOR_MODES, type DirectorMode } from "@/lib/zhiying/director/director-modes";
import { releaseDirectorFocusAfterPointer } from "@/lib/zhiying/director/director-shortcuts";
import type { DirectorSaveIndicator } from "@/lib/zhiying/director/director-save-wiring";
import type { DirectorRenderMode } from "@/lib/zhiying/director/types";
import { DirectorSelect } from "./director-inspectors";
import { DirectorIconButton } from "./director-scene-sidebar";

export function DirectorWorkbenchHeader({ title, mode, previewing, saveIndicator, retrying, recording, saving, canUndo, canRedo, renderMode, renderModeOptions, onboardingScope, onClose, onTitleChange, onUndo, onRedo, onModeChange, onPreviewingChange, onRetrySave, onRestartOnboarding, onRenderModeChange, onExport, onApply }: {
    title: string;
    mode: DirectorMode;
    /** LibTV「场景调整|成片预演」pills：预览态隐藏编辑位、CAM 取景自动播放。 */
    previewing: boolean;
    saveIndicator: DirectorSaveIndicator;
    retrying: boolean;
    recording: boolean;
    saving: boolean;
    canUndo: boolean;
    canRedo: boolean;
    renderMode: DirectorRenderMode;
    renderModeOptions: { label: string; value: DirectorRenderMode }[];
    /** 为空时隐藏引导入口：宿主没接 onboarding scope 就不渲染灯泡。 */
    onboardingScope: string;
    onClose: () => void;
    onTitleChange: (title: string) => void;
    onUndo: () => void;
    onRedo: () => void;
    onModeChange: (mode: DirectorMode) => void;
    onPreviewingChange: (previewing: boolean) => void;
    onRetrySave: () => void;
    onRestartOnboarding: () => void;
    onRenderModeChange: (mode: DirectorRenderMode) => void;
    /** 打开导出弹层（视频/图片/3D资产三 tab）。 */
    onExport: () => void;
    onApply: () => void;
}) {
    return (
        <header className="thin-scrollbar flex h-12 shrink-0 items-center gap-2 overflow-x-auto overflow-y-hidden border-b px-2" style={{ background: "var(--color-surface-panel)", borderColor: "var(--color-line)" }}>
            <DirectorIconButton label="关闭导演台" onClick={onClose}><X className="size-4" /></DirectorIconButton>
            <input value={title} aria-label="导演台标题" className="max-w-56 bg-transparent text-sm font-medium outline-none focus-visible:[box-shadow:0_1px_0_var(--color-line-strong)]" onChange={(event) => onTitleChange(event.target.value)} />
            <span className="h-5 w-px" style={{ background: "var(--color-line)" }} />
            <DirectorIconButton label="撤销" disabled={!canUndo} onClick={onUndo}><Undo2 className="size-4" /></DirectorIconButton>
            <DirectorIconButton label="重做" disabled={!canRedo} onClick={onRedo}><Redo2 className="size-4" /></DirectorIconButton>
            <span className="h-5 w-px" style={{ background: "var(--color-line)" }} />
            {/* 一级模式切换：小屏也必须可达，因此不加 max-lg:hidden。 */}
            <nav className="director-mode-switch" aria-label="导演台模式">
                {DIRECTOR_MODES.map((item) => (
                    <button key={item.mode} type="button" data-mode={item.mode} className={`director-mode-switch-button ${mode === item.mode ? "is-active" : ""}`} aria-pressed={mode === item.mode} title={item.hint} onClick={(event) => { onModeChange(item.mode); releaseDirectorFocusAfterPointer(event); }}>{item.label}</button>
                ))}
            </nav>
            {/* LibTV 阶段 pills：与一级模式正交——成片预演是「看」不是「摆/演/拍」。 */}
            <div role="group" aria-label="工作阶段" className="director-mode-switch">
                {([["adjust", "场景调整"], ["preview", "成片预演"]] as const).map(([id, label]) => (
                    <button key={id} type="button" className={`director-mode-switch-button ${id === "preview" === previewing ? "is-active" : ""}`} aria-pressed={id === "preview" === previewing} title={id === "preview" ? "成片预演：CAM 取景自动播放，编辑工具隐藏，Esc 退出" : "场景调整：回到编辑工具"} onClick={(event) => { onPreviewingChange(id === "preview"); releaseDirectorFocusAfterPointer(event); }}>{label}</button>
                ))}
            </div>
            <div className="ml-auto flex items-center gap-2">
                <span aria-live="polite" className="text-[10px]" style={{ color: saveIndicator.tone === "danger" ? "var(--color-destructive)" : undefined, opacity: saveIndicator.tone === "idle" ? 0.55 : 1 }}>{saveIndicator.label}</span>
                {saveIndicator.retryable ? <button type="button" className="flex h-7 items-center gap-1 rounded-md border border-white/10 px-2 text-xs hover:bg-white/5 disabled:opacity-50" disabled={retrying || saveIndicator.busy} onClick={onRetrySave}>{retrying || saveIndicator.busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}重试保存</button> : null}
            </div>
            <div className="flex items-center gap-1">
                {onboardingScope ? <DirectorIconButton label="重新开始引导" onClick={onRestartOnboarding}><Lightbulb className="size-4" /></DirectorIconButton> : null}
                <DirectorSelect value={renderMode} options={renderModeOptions} onChange={(value) => onRenderModeChange(value as DirectorRenderMode)} />
                <button type="button" className="flex h-7 items-center gap-1.5 rounded-md border border-white/10 px-2 text-xs hover:bg-white/5 disabled:opacity-50" disabled={recording} onClick={onExport}>{recording ? <LoaderCircle className="size-3.5 animate-spin" /> : <Video className="size-3.5" />}导出</button>
                <button type="button" className="flex h-7 items-center gap-1.5 rounded-md bg-white/85 px-2.5 text-xs font-medium text-neutral-900 hover:bg-white disabled:opacity-50" disabled={saving} onClick={onApply}>{saving ? <LoaderCircle className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}应用到镜头</button>
            </div>
        </header>
    );
}

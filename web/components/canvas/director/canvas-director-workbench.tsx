import { useEffect, useMemo, useRef, useState } from "react";

import { ConfirmDialog } from "@/app/admin/_components/confirm-dialog";
import { toast } from "@/components/ui/toast";
import { CanvasDirectorOnboarding } from "@/components/canvas/director/canvas-director-onboarding";
import { DirectorLightInspector, DirectorObjectInspector, DirectorShotInspector } from "@/components/canvas/director/director-inspectors";
import { DirectorSceneSidebar } from "@/components/canvas/director/director-scene-sidebar";
import { DirectorSequencer } from "@/components/canvas/director/director-sequencer";
import { DirectorViewportDock } from "@/components/canvas/director/director-viewport-dock";
import { DirectorPipOverlay } from "@/components/canvas/director/director-pip-overlay";
import { DirectorViewportHud } from "@/components/canvas/director/director-viewport-hud";
import { DirectorPilotHud } from "@/components/canvas/director/director-pilot-hud";
import { DirectorExportModal } from "@/components/canvas/director/director-export-modal";
import { DirectorShotStrip } from "@/components/canvas/director/director-shot-strip";
import { DirectorWorkbenchHeader } from "@/components/canvas/director/director-workbench-header";
import { useDirectorExport } from "@/components/canvas/director/use-director-export";
import { useDirectorSceneActions } from "@/components/canvas/director/use-director-scene-actions";
import { useDirectorSceneSession } from "@/components/canvas/director/use-director-scene-session";
import { DirectorViewport, type DirectorViewportHandle } from "@/components/canvas/director/viewport/director-viewport";
import { advanceDirectorPlayhead, snapDirectorTime } from "@/lib/zhiying/director/director-animation-semantics";
import { useDirectorPathDrawSession } from "@/components/canvas/director/use-director-path-draw-session";
import { recordDirectorDiagnostic } from "@/lib/zhiying/director/director-diagnostics-recorder";
import { directorModeCapabilities } from "@/lib/zhiying/director/director-modes";
import { compileDirectorPrompt } from "@/lib/zhiying/director/director-prompt-compiler";
import { isDirectorOutputSnapshotCurrent } from "@/lib/zhiying/director/director-session";
import { useDirectorShortcuts } from "@/components/canvas/director/use-director-shortcuts";
import { interpolateDirectorTransform, touchDirectorScene } from "@/lib/zhiying/director/director-scene";
import { describeDirectorSaveStatus, resolveDirectorCloseOutcome, shouldOfferDirectorDraftRecovery } from "@/lib/zhiying/director/director-save-wiring";
import { DIRECTOR_RENDER_MODE_LABELS } from "@/lib/zhiying/director/director-workbench-options";
import type { DirectorImageNode, DirectorModelAsset } from "@/lib/zhiying/director/host-ports";
import type { DirectorDraftEnvelope } from "@/lib/zhiying/director/director-save";
import type { DirectorScene, DirectorSceneOutput } from "@/lib/zhiying/director/types";
import { useDirectorWorkbenchStore } from "./workbench-store";

export function CanvasDirectorWorkbench({ open, scene, imageNodes, modelAssets, onboardingScope, onClose, onChange, onApply, onDeleteImageNode, onUploadModel, onUploadImage, onFlush }: {
    open: boolean;
    scene: DirectorScene | null;
    /** 画布上可落成「图片立牌」的图片节点窄面。 */
    imageNodes: DirectorImageNode[];
    /** 项目内可用 3D 模型资产（宿主通过 listDirectorModelAssets 提供）。 */
    modelAssets: DirectorModelAsset[];
    onboardingScope: string;
    onClose: () => void;
    onChange: (scene: DirectorScene) => void;
    onApply: (output: DirectorSceneOutput) => Promise<void>;
    onDeleteImageNode: (nodeId: string) => void;
    /** glb/gltf 上传由宿主执行（入库 + 落文件），返回可直接进场景的模型资产。 */
    onUploadModel: (file: File) => Promise<DirectorModelAsset>;
    /** 全景图持久化上传：blob → 可持久地址；省略或失败时回落 dataURL 存进场景。 */
    onUploadImage?: (blob: Blob, fileName: string) => Promise<string>;
    onFlush?: () => void | Promise<void>;
}) {
    const viewportRef = useRef<DirectorViewportHandle>(null);
    const modelInputRef = useRef<HTMLInputElement>(null);
    const [saving, setSaving] = useState(false);
    const [onboardingRestartSignal, setOnboardingRestartSignal] = useState(0);
    const [recoveryCandidate, setRecoveryCandidate] = useState<DirectorDraftEnvelope | null>(null);
    const [closeFailure, setCloseFailure] = useState<string | null>(null);
    const mode = useDirectorWorkbenchStore((state) => state.mode);
    const viewMode = useDirectorWorkbenchStore((state) => state.viewMode);
    const setViewMode = useDirectorWorkbenchStore((state) => state.setViewMode);
    const setMode = useDirectorWorkbenchStore((state) => state.setMode);
    const selectedObjectId = useDirectorWorkbenchStore((state) => state.selectedObjectId);
    const selectedLightId = useDirectorWorkbenchStore((state) => state.selectedLightId);
    const transformMode = useDirectorWorkbenchStore((state) => state.transformMode);
    const renderMode = useDirectorWorkbenchStore((state) => state.renderMode);
    const displayMode = useDirectorWorkbenchStore((state) => state.displayMode);
    const quadView = useDirectorWorkbenchStore((state) => state.quadView);
    const pip = useDirectorWorkbenchStore((state) => state.pip);
    const pipOutlines = useDirectorWorkbenchStore((state) => state.pipOutlines);
    const pipNameplates = useDirectorWorkbenchStore((state) => state.pipNameplates);
    const playhead = useDirectorWorkbenchStore((state) => state.playhead);
    const playing = useDirectorWorkbenchStore((state) => state.playing);
    const selectedBone = useDirectorWorkbenchStore((state) => state.selectedBone);
    const autoKey = useDirectorWorkbenchStore((state) => state.autoKey);
    const sequencerHeight = useDirectorWorkbenchStore((state) => state.sequencerHeight);
    const sequencerVisible = useDirectorWorkbenchStore((state) => state.sequencerVisible);
    const setSelectedObjectId = useDirectorWorkbenchStore((state) => state.setSelectedObjectId);
    const setSelectedLightId = useDirectorWorkbenchStore((state) => state.setSelectedLightId);
    const setTransformMode = useDirectorWorkbenchStore((state) => state.setTransformMode);
    const setRenderMode = useDirectorWorkbenchStore((state) => state.setRenderMode);
    const setPlayhead = useDirectorWorkbenchStore((state) => state.setPlayhead);
    const setPlaying = useDirectorWorkbenchStore((state) => state.setPlaying);
    const setSelectedBone = useDirectorWorkbenchStore((state) => state.setSelectedBone);
    const setAutoKey = useDirectorWorkbenchStore((state) => state.setAutoKey);
    const setSequencerHeight = useDirectorWorkbenchStore((state) => state.setSequencerHeight);
    const setSequencerVisible = useDirectorWorkbenchStore((state) => state.setSequencerVisible);
    const setPip = useDirectorWorkbenchStore((state) => state.setPip);
    const setPipAnchors = useDirectorWorkbenchStore((state) => state.setPipAnchors);
    const previewing = useDirectorWorkbenchStore((state) => state.previewing);
    const setPreviewing = useDirectorWorkbenchStore((state) => state.setPreviewing);
    const [exportOpen, setExportOpen] = useState(false);


    const session = useDirectorSceneSession({ open, scene, persistScene: onChange, flushPersistence: onFlush });
    const { draft, draftRef, history, future, undo, redo, commit, stagedTransaction, replaceWithoutHistory, writeDraft, mirrorDraft, saveController, saveControllerRef } = session;
    const saveIndicator = describeDirectorSaveStatus(saveController.progress);

    // 模式决定显示什么：时间轴、关键帧、骨骼、摄影机工具与可选渲染视图都从这里派生。
    const capabilities = directorModeCapabilities(mode);
    const renderModeOptions = useMemo(() => DIRECTOR_RENDER_MODE_LABELS.filter((option) => capabilities.renderModes.includes(option.value)), [capabilities.renderModes]);

    const closingRef = useRef(false);
    const recoveryPromptedRef = useRef<string | null>(null);
    const [retrying, setRetrying] = useState(false);

    const activeShot = draft?.shots?.find((item) => item.id === draft.activeShotId) || draft?.shots?.[0] || null;
    const activeCamera = draft?.cameras?.find((item) => item.id === activeShot?.cameraId) || draft?.cameras?.[0] || null;
    const selectedObject = draft?.objects?.find((item) => item.id === selectedObjectId) || null;
    const selectedLight = draft?.lights?.find((item) => item.id === selectedLightId) || null;
    // 写入关键帧的目的时间用吸附值；取值/显示/手势起点一律用 raw playhead。
    const snappedPlayhead = snapDirectorTime(playhead, activeShot?.fps || 24);
    const selectedObjectRendered = selectedObject ? interpolateDirectorTransform(selectedObject.transform, selectedObject.keyframes, playhead) : null;

    const actions = useDirectorSceneActions({
        session, viewportRef, activeShot, activeCamera, selectedObject,
        selectedObjectId, selectedLightId, selectedBone, playhead, autoKey, snappedPlayhead,
        setSelectedObjectId, setSelectedLightId, setSelectedBone, setPlayhead, onUploadModel, onUploadImage,
    });

    const retrySave = async () => {
        setRetrying(true);
        try {
            if (await saveController.retry()) {
                recordDirectorDiagnostic("DIRECTOR_SAVE_RETRY_RECOVERED", { sceneId: draftRef.current?.id, revision: saveController.progress.revision, userInitiated: true });
                toast.add({ title: "已保存到项目", type: "success" });
                return;
            }
            // 只有真的存在合法本地候选才敢说草稿已保留。
            const draftStored = Boolean(saveController.restoreCandidate());
            recordDirectorDiagnostic("DIRECTOR_SAVE_RETRY_FAILED", { sceneId: draftRef.current?.id, revision: saveController.progress.revision, draftStored, userInitiated: true });
            if (!draftStored) recordDirectorDiagnostic("DIRECTOR_SAVE_DRAFT_UNAVAILABLE", { sceneId: draftRef.current?.id, revision: saveController.progress.revision });
            toast.add({ title: draftStored ? "远端保存失败，本地草稿已保留，可稍后重试" : "远端和本地都未保存，请不要关闭导演台并继续重试", type: "error" });
        } finally {
            setRetrying(false);
        }
    };

    // 打开会话时检查合法本地恢复候选：同一场景只提示一次，恢复/放弃都必须有明确结果。
    useEffect(() => {
        if (!open || !scene) return;
        if (recoveryPromptedRef.current === scene.id) return;
        recoveryPromptedRef.current = scene.id;
        const controller = saveControllerRef.current;
        const candidate = controller?.restoreCandidate() ?? null;
        if (!controller || !candidate) return;
        if (!shouldOfferDirectorDraftRecovery({ candidate, authoritativeScene: scene })) return;
        setRecoveryCandidate(candidate);
    }, [open, scene, saveControllerRef]);

    useEffect(() => {
        if (!playing || !activeShot) return;
        let frame = 0;
        let last = performance.now();
        let pending = 0;
        const frameInterval = 1 / Math.max(1, Math.min(120, activeShot.fps || 24));
        const tick = (now: number) => {
            pending += Math.max(0, (now - last) / 1000);
            last = now;
            if (pending >= frameInterval) {
                const elapsed = Math.floor(pending / frameInterval) * frameInterval;
                pending -= elapsed;
                setPlayhead(advanceDirectorPlayhead(useDirectorWorkbenchStore.getState().playhead, elapsed, activeShot.duration));
            }
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [activeShot, playing, setPlayhead]);

    const applyToCanvas = async () => {
        stagedTransaction.end("commit");
        const current = draftRef.current;
        if (!current || !activeShot || !viewportRef.current) return;
        const expected = { scene: current, shotId: activeShot.id };
        setSaving(true);
        try {
            const beauty = await viewportRef.current.capture("beauty");
            const depth = await viewportRef.current.capture("depth").catch(() => undefined);
            const normal = await viewportRef.current.capture("normal").catch(() => undefined);
            if (!isDirectorOutputSnapshotCurrent(draftRef.current, expected)) throw new Error("输出期间场景或镜头已变化，请重试");
            const prompt = compileDirectorPrompt(current, activeShot);
            // 先镜像最新 scene，再做 canvas 输出；失败时 draft 保留可继续重试。
            const next = touchDirectorScene(current);
            writeDraft(next);
            saveControllerRef.current?.commitScene(next);
            onChange(next);
            await onApply({ scene: next, shot: activeShot, prompt, beauty, depth, normal });
            toast.add({ title: "导演台构图已回写画布", type: "success" });
        } catch (error) {
            toast.add({ title: error instanceof Error ? error.message : "导演台输出失败", type: "error" });
        } finally {
            setSaving(false);
        }
    };

    const { recording, exportClayVideo, exportStill, exportGlb, exportJson } = useDirectorExport({ session, viewportRef, activeShot, playing, playhead, setPlayhead, setPlaying, onChange, onApply });

    // 画线会话：目标锁定/采点阈值/提交全在 hook 内，workbench 只拿状态与回调。
    const { pathDrawMode, pathDrawPoints, startPathDraw, handlePathDrawPoint, handlePathDrawFinish, handlePathDrawCancel } = useDirectorPathDrawSession(actions, toast);
    // 掌镜 UI 态在 store；快照落帧走 actions.recordPilotSnapshot。
    const piloting = useDirectorWorkbenchStore((state) => state.piloting);

    /** 关闭统一入口：取消未结束的预览、镜像当前 draft，再按 prepareClose 决策是否真的退出。 */
    const closeWorkbench = () => {
        if (closingRef.current) return;
        closingRef.current = true;
        stagedTransaction.end("cancel");
        mirrorDraft();
        void (async () => {
            let decision;
            try {
                decision = resolveDirectorCloseOutcome(await saveController.prepareClose());
            } catch {
                toast.add({ title: "关闭前的保存检查失败，已留在导演台", type: "error" });
                closingRef.current = false;
                return;
            }
            if (decision.kind === "close") { onClose(); return; }
            if (decision.kind === "blocked") {
                recordDirectorDiagnostic("DIRECTOR_CLOSE_BLOCKED", { sceneId: draftRef.current?.id, saveOutcome: "stay", revision: saveController.progress.revision, draftStored: saveController.progress.draftStored });
                toast.add({ title: decision.message, type: "error" });
                closingRef.current = false;
                return;
            }
            setCloseFailure(decision.message);
        })();
    };

    useDirectorShortcuts({
        open, historyLength: history.length, futureLength: future.length,
        selectedObject, selectedLight, selectedObjectId, selectedLightId, selectedBone, playing, pip, previewing, piloting, setPip, setPreviewing,
        setTransformMode, setSelectedObjectId, setSelectedLightId, setSelectedBone, setPlaying,
        onFocus: actions.focusActive,
        undo, redo, removeObject: actions.removeObject, removeLight: actions.removeLight, updateObject: actions.updateObject,
    });

    if (!open || !draft || !activeShot) return null;

    return (
        <div data-canvas-no-zoom data-director-workbench="true" className="fixed inset-0 z-[60] flex min-h-0 flex-col overflow-hidden" style={{ background: "var(--color-surface-canvas)", color: "var(--color-ink)" }}>
            <DirectorWorkbenchHeader
                title={draft.title} mode={mode} previewing={previewing} saveIndicator={saveIndicator} retrying={retrying}
                recording={recording} saving={saving} canUndo={history.length > 0} canRedo={future.length > 0}
                renderMode={renderMode} renderModeOptions={renderModeOptions} onboardingScope={onboardingScope}
                onClose={closeWorkbench} onTitleChange={(title) => replaceWithoutHistory((current) => ({ ...current, title }))}
                onUndo={undo} onRedo={redo} onModeChange={setMode} onPreviewingChange={setPreviewing} onRetrySave={() => void retrySave()}
                onRestartOnboarding={() => setOnboardingRestartSignal((value) => value + 1)}
                onRenderModeChange={setRenderMode} onExport={() => setExportOpen(true)} onApply={() => void applyToCanvas()}
            />

            <div className="grid min-h-0 flex-1 grid-cols-[220px_minmax(0,1fr)_292px] max-lg:grid-cols-[180px_minmax(0,1fr)]">
                <DirectorSceneSidebar
                    draft={draft} activeShotCameraId={activeShot.cameraId} selectedObjectId={selectedObjectId} selectedLightId={selectedLightId}
                    modelAssets={modelAssets} imageNodes={imageNodes} modelInputRef={modelInputRef}
                    onSelectObject={setSelectedObjectId} onSelectLight={setSelectedLightId}
                    onSelectCamera={(cameraId) => { setSelectedObjectId(null); setSelectedLightId(null); actions.updateShot(activeShot.id, { cameraId }); }}
                    onRemoveObject={actions.removeObject} onRemoveLight={actions.removeLight} onRemoveCamera={actions.removeCamera}
                    onAddActor={actions.addActor} onAddPrimitive={actions.addPrimitive} onAddLight={() => actions.addLight()} onAddLightOfType={actions.addLight} onAddCamera={actions.addCamera}
                    onAddModelAsset={actions.addModelAsset} onAddBillboard={actions.addBillboard} onDeleteImageNode={onDeleteImageNode} onUploadModel={(file) => void actions.uploadModel(file)}
                    onToggleObjectVisibility={(id) => { const item = draft.objects.find((entry) => entry.id === id); if (item) actions.updateObject(id, { visible: !item.visible }); }}
                    onToggleLightVisibility={(id) => { const item = draft.lights.find((entry) => entry.id === id); if (item) actions.updateLight(id, { visible: item.visible === false }); }}
                    onImportPanorama={(file) => void actions.importPanorama(file)} onUpdatePanorama={actions.updatePanorama} onRemovePanorama={actions.removePanorama} onSetPathCollision={actions.setPathCollision}
                />

                <main className="relative min-h-0 overflow-hidden" style={{ background: "var(--director-workspace-bg)" }}>
                    <DirectorViewport ref={viewportRef} scene={draft} selectedObjectId={selectedObjectId} selectedBone={selectedBone} transformMode={transformMode} renderMode={renderMode} playhead={playhead} showMotionPaths={capabilities.timeline} viewMode={viewMode} onViewModeChange={setViewMode} displayMode={displayMode} quad={quadView} onQuadPaneActivate={setViewMode} pip={pip} pipOutlines={pipOutlines} pipNameplates={pipNameplates} onPipAnchors={setPipAnchors} previewing={previewing} piloting={piloting} onPilotRecord={actions.recordPilotSnapshot} pathDraw={pathDrawMode ? { mode: pathDrawMode, points: pathDrawPoints } : null} onPathDrawPoint={handlePathDrawPoint} onPathDrawFinish={handlePathDrawFinish} onPathDrawCancel={handlePathDrawCancel} onSelectObject={pathDrawMode ? () => undefined : setSelectedObjectId} onSelectBone={setSelectedBone} onObjectTransform={actions.handleObjectTransform} onBoneTransform={actions.handleBoneTransform} onActorRigReady={actions.handleActorRigReady} />
                    <DirectorViewportHud onFocus={actions.focusActive} onStartPathDraw={startPathDraw} />
                    {piloting ? <DirectorPilotHud scene={draft} /> : null}
                    {pathDrawMode ? <div className="director-pathdraw-chip" role="status">
                        <span>{pathDrawMode === "drag" ? "按住左键在地面拖画轨道" : `逐点点击地面画轨道（${pathDrawPoints.length} 点）`}</span>
                        {pathDrawMode === "click" ? <button type="button" onClick={handlePathDrawFinish}>完成</button> : null}
                        <button type="button" onClick={handlePathDrawCancel}>取消</button>
                    </div> : null}
                    {/* PIP DOM 覆盖层与 GL inset 共用同一矩形公式；CAM/四视图下与 GL 侧同步隐藏。 */}
                    {pip && !quadView && viewMode !== "camera" ? <DirectorPipOverlay shot={activeShot} camera={activeCamera} /> : null}
                    <DirectorShotStrip scene={draft} onSelectShot={(id) => { commit((current) => ({ ...current, activeShotId: id })); setPlayhead(0); }} />
                    <div className="pointer-events-none absolute left-3 top-3 rounded-md bg-black/60 px-2 py-1 text-[11px] font-medium text-white/85 backdrop-blur">{activeShot.name} · {activeCamera?.name || "无摄影机"} · {activeShot.duration}s</div>
                    <CanvasDirectorOnboarding scope={onboardingScope} open={open} restartSignal={onboardingRestartSignal} className="absolute right-3 top-3 z-50 w-[min(360px,calc(100%-24px))]" />
                    <DirectorViewportDock transformMode={transformMode} renderMode={renderMode} renderModes={capabilities.renderModes} onTransformModeChange={setTransformMode} onRenderModeChange={setRenderMode} onAddActor={actions.addActor} onAddBox={() => actions.addPrimitive("box", "立方体")} onAddLight={actions.addLight} onAddCamera={actions.addCamera} onAlignCamera={actions.alignCameraToView} />
                </main>

                <aside className="thin-scrollbar min-h-0 overflow-y-auto border-l max-lg:col-span-2 max-lg:max-h-[40vh] max-lg:border-l-0 max-lg:border-t" style={{ background: "var(--color-surface-panel)", borderColor: "var(--color-line)" }}>
                    {/* 摄影机模式下右栏固定显示 shot/camera 检查器：对齐视图与运镜是这个模式的主入口。 */}
                    {selectedObject && !capabilities.cameraTools ? <DirectorObjectInspector object={selectedObject} rendered={selectedObjectRendered || selectedObject.transform} playhead={snappedPlayhead} selectedBone={selectedBone} capabilities={capabilities} onSelectBone={setSelectedBone} onUpdate={(patch) => actions.updateObject(selectedObject.id, patch)} onTransformEdit={(edited) => actions.handleObjectTransform(selectedObject.id, selectedObjectRendered || selectedObject.transform, edited)} onBoneRotationStage={(rotation) => selectedBone && actions.writeBoneRotation(selectedObject.id, selectedBone, rotation, "stage")} onBoneRotationCommit={() => stagedTransaction.end("commit")} onAddKeyframe={actions.recordSelectedKeyframe} onDelete={() => actions.removeObject(selectedObject.id)} /> : selectedLight && !capabilities.cameraTools ? <DirectorLightInspector light={selectedLight} onUpdate={(patch) => actions.updateLight(selectedLight.id, patch)} onDelete={() => actions.removeLight(selectedLight.id)} /> : <DirectorShotInspector shot={activeShot} camera={activeCamera} cameras={draft.cameras} actors={draft.objects.filter((item) => item.kind === "actor" || item.primitive === "character")} capabilities={capabilities} onUpdateShot={(patch) => actions.updateShot(activeShot.id, patch)} onUpdateCamera={(patch) => activeCamera && actions.updateCamera(activeCamera.id, patch)} onAddCameraKeyframe={actions.addCameraKeyframe} onApplyCameraMove={actions.applyCameraMove} onApplyCameraTemplate={actions.applyCameraTemplate} onAlignCameraToView={actions.alignCameraToView} onExportClay={() => void exportClayVideo()} recording={recording} />}
                </aside>
            </div>

            {/* 时间轴只属于动画模式：其他模式下它不渲染，Auto Key 与录制入口一并消失。 */}
            {capabilities.timeline ? <DirectorSequencer scene={draft} shot={activeShot} camera={activeCamera} objects={draft.objects} selectedObjectId={selectedObjectId} selectedBone={selectedBone} playhead={playhead} playing={playing} autoKey={autoKey} height={sequencerHeight} visible={sequencerVisible} onPlayToggle={() => setPlaying(!playing)} onPlayheadChange={setPlayhead} onAutoKeyChange={setAutoKey} onHeightChange={setSequencerHeight} onVisibilityChange={setSequencerVisible} onSelectObject={setSelectedObjectId} onSelectBone={setSelectedBone} onRecordKeyframe={actions.recordSelectedKeyframe} onAddShot={actions.addShot} onDeleteKeyframe={actions.deleteKeyframe} onSetKeyframeEasing={actions.setKeyframeEasing} onSelectShot={(id) => { commit((current) => ({ ...current, activeShotId: id })); setPlayhead(0); }} /> : null}

            <ConfirmDialog
                open={recoveryCandidate !== null}
                onOpenChange={(next) => {
                    if (next) return;
                    // 取消 = 放弃本地草稿（与上游 modal.onCancel 语义一致）。
                    if (recoveryCandidate && saveControllerRef.current?.discardDraft()) toast.add({ title: "已放弃本地草稿", type: "success" });
                    else toast.add({ title: "草稿删除失败，下次打开可能仍会提示", type: "error" });
                    setRecoveryCandidate(null);
                }}
                title="发现未保存的本地草稿"
                description={recoveryCandidate ? `这个镜头存在一份比项目更新的本地草稿（修订 ${recoveryCandidate.revision}）。恢复后会立即写回项目并保存。` : undefined}
                confirmText="恢复草稿"
                cancelText="放弃草稿"
                onConfirm={() => {
                    if (!recoveryCandidate) return;
                    if (!saveControllerRef.current?.restoreDraft(recoveryCandidate)) {
                        toast.add({ title: "草稿恢复失败，已保留当前场景", type: "error" });
                        return;
                    }
                    writeDraft(recoveryCandidate.scene);
                    toast.add({ title: "已恢复本地草稿并写回项目", type: "success" });
                    setRecoveryCandidate(null);
                }}
            />
            <ConfirmDialog
                open={closeFailure !== null}
                onOpenChange={(next) => { if (!next) { setCloseFailure(null); closingRef.current = false; } }}
                title="远端保存失败"
                description={closeFailure ?? undefined}
                confirmText="仍然离开"
                cancelText="留在导演台"
                destructive
                onConfirm={() => onClose()}
            />
            <DirectorExportModal
                open={exportOpen} recording={recording} activeShot={activeShot}
                onClose={() => setExportOpen(false)}
                onExportVideo={() => { setExportOpen(false); void exportClayVideo(); }}
                onExportStill={(mode) => { setExportOpen(false); void exportStill(mode); }}
                onExportGlb={() => { setExportOpen(false); void exportGlb(); }}
                onExportJson={() => { setExportOpen(false); exportJson(); }}
            />
        </div>
    );
}

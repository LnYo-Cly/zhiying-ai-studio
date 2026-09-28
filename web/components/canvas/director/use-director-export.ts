import { useState } from "react";

import { toast } from "@/components/ui/toast";
import { compileDirectorPrompt } from "@/lib/zhiying/director/director-prompt-compiler";
import { isDirectorOutputSnapshotCurrent } from "@/lib/zhiying/director/director-session";
import { touchDirectorScene } from "@/lib/zhiying/director/director-scene";
import { exportSceneJson } from "@/lib/zhiying/director/director-viewport-capture";
import type { DirectorRenderMode, DirectorScene, DirectorSceneOutput, DirectorShot } from "@/lib/zhiying/director/types";

import type { DirectorViewportHandle } from "./viewport/director-viewport";
import type { useDirectorSceneSession } from "./use-director-scene-session";

type Session = ReturnType<typeof useDirectorSceneSession>;

function downloadBlob(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
}

const safeFileStem = (name: string) => name.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "") || "director";

/**
 * 导演台导出簇：白膜视频（回写画布）、当前帧 PNG、场景 GLB、项目 JSON。
 * 从 workbench 拆出的唯一理由是行数纪律；视频链路逻辑与既有一致。
 */
export function useDirectorExport({ session, viewportRef, activeShot, playing, playhead, setPlayhead, setPlaying, onChange, onApply }: {
    session: Session;
    viewportRef: React.RefObject<DirectorViewportHandle | null>;
    activeShot: DirectorShot | null;
    playing: boolean;
    playhead: number;
    setPlayhead: (time: number) => void;
    setPlaying: (playing: boolean) => void;
    onChange: (scene: DirectorScene) => void;
    onApply: (output: DirectorSceneOutput) => Promise<void>;
}) {
    const { draftRef, stagedTransaction, writeDraft, saveControllerRef } = session;
    const [recording, setRecording] = useState(false);

    const exportClayVideo = async () => {
        stagedTransaction.end("commit");
        const current = draftRef.current;
        if (!current || !activeShot || !viewportRef.current || recording) return;
        const expected = { scene: current, shotId: activeShot.id };
        setRecording(true);
        const wasPlaying = playing;
        const previousPlayhead = playhead;
        setPlayhead(0);
        setPlaying(true);
        try {
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            const clayVideo = await viewportRef.current.recordVideo(activeShot.duration, activeShot.fps);
            if (!isDirectorOutputSnapshotCurrent(draftRef.current, expected)) throw new Error("录制期间场景或镜头已变化，请重试");
            const next = touchDirectorScene(draftRef.current || current);
            writeDraft(next);
            saveControllerRef.current?.commitScene(next);
            onChange(next);
            const beauty = await viewportRef.current.capture("beauty");
            if (!isDirectorOutputSnapshotCurrent(draftRef.current, { scene: next, shotId: expected.shotId })) throw new Error("输出期间场景或镜头已变化，请重试");
            await onApply({ scene: next, shot: activeShot, prompt: compileDirectorPrompt(next, activeShot), beauty, clayVideo, clayVideoMimeType: clayVideo.type });
            toast.add({ title: "白膜视频已回写画布", type: "success" });
        } catch (error) {
            toast.add({ title: error instanceof Error ? error.message : "白膜视频导出失败", type: "error" });
        } finally {
            setPlaying(wasPlaying);
            setPlayhead(previousPlayhead);
            setRecording(false);
        }
    };

    /** 当前帧静帧：按所选渲染视图截一帧 PNG 下载到本地（不进画布）。 */
    const exportStill = async (mode: DirectorRenderMode) => {
        const scene = draftRef.current;
        if (!viewportRef.current || !scene) return;
        try {
            const blob = await viewportRef.current.capture(mode);
            downloadBlob(blob, `${safeFileStem(activeShot?.name || scene.title)}-${mode}.png`);
        } catch (error) {
            toast.add({ title: error instanceof Error ? error.message : "静帧导出失败", type: "error" });
        }
    };

    /** 场景 GLB：导出根组（对象+地面）打包为 glTF binary，供外部 DCC 继续用。 */
    const exportGlb = async () => {
        const scene = draftRef.current;
        if (!viewportRef.current || !scene) return;
        try {
            const blob = await viewportRef.current.exportGlb();
            downloadBlob(blob, `${safeFileStem(scene.title)}.glb`);
        } catch (error) {
            toast.add({ title: error instanceof Error ? error.message : "GLB 导出失败", type: "error" });
        }
    };

    /** 项目 JSON：DirectorScene 原样落盘，回工作台可继续编辑。 */
    const exportJson = () => {
        const scene = draftRef.current;
        if (!scene) return;
        downloadBlob(exportSceneJson(scene), `${safeFileStem(scene.title)}.director.json`);
    };

    return { recording, exportClayVideo, exportStill, exportGlb, exportJson };
}

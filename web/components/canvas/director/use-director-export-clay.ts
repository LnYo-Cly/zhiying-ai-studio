import { useState } from "react";

import { toast } from "@/components/ui/toast";
import { compileDirectorPrompt } from "@/lib/zhiying/director/director-prompt-compiler";
import { isDirectorOutputSnapshotCurrent } from "@/lib/zhiying/director/director-session";
import { touchDirectorScene } from "@/lib/zhiying/director/director-scene";
import type { DirectorScene, DirectorSceneOutput, DirectorShot } from "@/lib/zhiying/director/types";

import type { DirectorViewportHandle } from "./viewport/director-viewport";
import type { useDirectorSceneSession } from "./use-director-scene-session";

type Session = ReturnType<typeof useDirectorSceneSession>;

/**
 * 白膜视频导出：录制 → 快照校验 → 落 scene.updatedAt 并保存 → 截 beauty 封面 → 回喂画布。
 * 从 workbench 拆出的唯一理由是行数纪律；逻辑与此前完全一致。
 */
export function useDirectorExportClay({ session, viewportRef, activeShot, playing, playhead, setPlayhead, setPlaying, onChange, onApply }: {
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

    return { recording, exportClayVideo };
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createDirectorTransaction, installDirectorTerminalListeners, type DirectorTransaction } from "@/lib/zhiying/director/director-gesture-transaction";
import { isDirectorOutputSnapshotCurrent, shouldReinitializeDirectorSession } from "@/lib/zhiying/director/director-session";
import { shouldBlockDirectorUnload } from "@/lib/zhiying/director/director-save-wiring";
import { touchDirectorScene } from "@/lib/zhiying/director/director-scene";
import type { DirectorScene } from "@/lib/zhiying/director/types";
import { useDirectorSaveCoordinator, type DirectorSaveController } from "./use-director-save-coordinator";
import { useDirectorWorkbenchStore } from "./workbench-store";

/**
 * 导演台会话层：draft / 历史栈 / 暂存手势 / 保存协调 / 关闭与卸载生命周期。
 *
 * 不变量（与上游 BeefTV 一致）：
 * - commit() 是唯一产生 canonical revision 的编辑入口；stageGesture 只写草稿不记历史。
 * - mirrorDraft 只镜像当前 draft 到项目，不产生 revision；卸载/pagehide/关台前都走它兜底。
 * - stagedTransaction 常驻安装终端监听；切换选择/关闭前必须 end，避免新手势消费旧 base。
 * - 会话初始化只认 scene.id：同 id 的父级镜像回流绝不重建会话。
 */
export function useDirectorSceneSession(input: { open: boolean; scene: DirectorScene | null; persistScene: (scene: DirectorScene) => void; flushPersistence?: () => void | Promise<void> }) {
    const { open, scene, persistScene, flushPersistence } = input;
    const [draft, setDraft] = useState<DirectorScene | null>(null);
    const [history, setHistory] = useState<DirectorScene[]>([]);
    const [future, setFuture] = useState<DirectorScene[]>([]);
    const resetWorkbench = useDirectorWorkbenchStore((state) => state.reset);
    const selectedObjectId = useDirectorWorkbenchStore((state) => state.selectedObjectId);
    const selectedBone = useDirectorWorkbenchStore((state) => state.selectedBone);

    const draftRef = useRef<DirectorScene | null>(null);
    const stagedRef = useRef<DirectorTransaction | null>(null);
    const initializedSceneIdRef = useRef<string | null>(null);
    const persistSceneRef = useRef(persistScene);
    const flushPersistenceRef = useRef(flushPersistence);
    useEffect(() => { persistSceneRef.current = persistScene; flushPersistenceRef.current = flushPersistence; }, [persistScene, flushPersistence]);

    // 按 scene.id 持有唯一 coordinator：flush 先把 request.scene 写回项目，再等持久化完成。
    const saveController = useDirectorSaveCoordinator({
        sceneId: scene?.id ?? null,
        initialScene: scene,
        persistScene: (next) => persistSceneRef.current(next),
        flushPersistence: () => flushPersistenceRef.current?.(),
    });
    const saveControllerRef = useRef<DirectorSaveController>(saveController);
    saveControllerRef.current = saveController;

    const writeDraft = useCallback((next: DirectorScene | null) => {
        draftRef.current = next;
        setDraft(next);
    }, []);

    /** 仅镜像当前 draft 到项目场景表，不产生 canonical 提交（取消预览/idle pagehide/卸载兜底）。 */
    const mirrorDraft = useCallback(() => {
        const current = draftRef.current;
        if (!current || initializedSceneIdRef.current !== current.id) return;
        persistSceneRef.current(current);
    }, []);

    /** 真实 canonical 提交：先交给 coordinator（本地草稿 + 远端保存），再镜像到项目。 */
    const commitDraft = useCallback(() => {
        const current = draftRef.current;
        if (!current || initializedSceneIdRef.current !== current.id) return;
        saveControllerRef.current?.commitScene(current);
        persistSceneRef.current(current);
    }, []);

    const writeAndPublish = useCallback((next: DirectorScene) => {
        writeDraft(next);
        saveControllerRef.current?.commitScene(next);
        persistSceneRef.current(next);
    }, [writeDraft]);

    // 会话初始化只认 scene id：同 id 的父级镜像回流不得重建会话。
    useEffect(() => {
        if (!open || !scene) return;
        if (!shouldReinitializeDirectorSession({ initializedSceneId: initializedSceneIdRef.current, nextSceneId: scene.id })) return;
        const next = structuredClone(scene);
        next.shots = next.shots.map((shot) => ({ ...shot, fps: shot.fps || 24 }));
        stagedRef.current?.end("cancel");
        initializedSceneIdRef.current = scene.id;
        writeDraft(next);
        setHistory([]);
        setFuture([]);
        resetWorkbench();
    }, [open, resetWorkbench, scene, writeDraft]);

    const commit = useCallback((updater: (current: DirectorScene) => DirectorScene) => {
        // 普通提交前先终结暂存手势，避免新动作消费旧 base。
        stagedRef.current?.end("commit");
        const current = draftRef.current;
        if (!current) return;
        setHistory((items) => [...items.slice(-49), structuredClone(current)]);
        setFuture([]);
        writeAndPublish(touchDirectorScene(updater(current)));
    }, [writeAndPublish]);

    /** 暂存型手势（数值滑杆）：实时预览写草稿但不产生历史，也不镜像到项目。 */
    const stagedTransaction = useMemo(() => createDirectorTransaction<DirectorScene>({
        read: () => draftRef.current,
        // 取消：恢复快照且绝不发布被取消的值。
        restore: (snapshot) => writeDraft(snapshot),
        commit: (from) => {
            setHistory((items) => [...items.slice(-49), from]);
            setFuture([]);
            // 手势成功终态是真实 canonical 提交。
            commitDraft();
        },
        setActive: () => undefined,
    }), [commitDraft, writeDraft]);
    stagedRef.current = stagedTransaction;

    const stageGesture = useCallback((updater: (current: DirectorScene) => DirectorScene) => {
        const current = draftRef.current;
        if (!current) return;
        stagedTransaction.begin();
        writeDraft(touchDirectorScene(updater(current)));
    }, [stagedTransaction, writeDraft]);

    /** 无历史但持久的变化（标题、rig/motionClips 等）同样要镜像。 */
    const replaceWithoutHistory = useCallback((updater: (current: DirectorScene) => DirectorScene) => {
        const current = draftRef.current;
        if (current) writeAndPublish(touchDirectorScene(updater(current)));
    }, [writeAndPublish]);

    // 暂存手势的终止生命周期：常驻安装，非活跃时 end 为空操作。
    useEffect(() => installDirectorTerminalListeners(stagedTransaction, {
        window,
        document,
        isHidden: () => document.visibilityState === "hidden",
    }), [stagedTransaction]);

    // 切换选择/骨骼、关闭或卸载前必须先终止旧手势，不能让新选择消费旧 base。
    useEffect(() => () => stagedTransaction.end("cancel"), [open, selectedBone, selectedObjectId, stagedTransaction]);

    // 离开页面：active 预览由 end("commit") 完成真实提交，idle 只镜像；落盘统一交给 controller。
    useEffect(() => {
        const onPageHide = () => {
            if (stagedTransaction.active()) stagedTransaction.end("commit");
            else mirrorDraft();
            // 只调用 handlePageHide：dirty 时它自己会 persist + flush，组件再叠一次就是重复落盘。
            void saveControllerRef.current?.handlePageHide();
        };
        // 异步 flush 不可能阻塞卸载：这里只同步声明「仍有未确认改动」，让浏览器自己弹保护。
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            const controller = saveControllerRef.current;
            if (!controller || !shouldBlockDirectorUnload(controller.progress)) return;
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("pagehide", onPageHide);
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => {
            window.removeEventListener("pagehide", onPageHide);
            window.removeEventListener("beforeunload", onBeforeUnload);
        };
    }, [mirrorDraft, stagedTransaction]);

    // 卸载兜底：只把最新 draft 镜像回项目，不制造新的 canonical revision。
    useEffect(() => () => {
        stagedRef.current?.end("cancel");
        mirrorDraft();
    }, [mirrorDraft]);

    const undo = useCallback(() => {
        setHistory((items) => {
            const previous = items.at(-1);
            const current = draftRef.current;
            if (!previous || !current) return items;
            setFuture((rest) => [structuredClone(current), ...rest].slice(0, 50));
            writeAndPublish(previous);
            return items.slice(0, -1);
        });
    }, [writeAndPublish]);
    const redo = useCallback(() => {
        setFuture((items) => {
            const next = items[0];
            const current = draftRef.current;
            if (!next || !current) return items;
            setHistory((rest) => [...rest, structuredClone(current)].slice(-50));
            writeAndPublish(next);
            return items.slice(1);
        });
    }, [writeAndPublish]);

    return {
        draft,
        draftRef,
        history,
        future,
        undo,
        redo,
        commit,
        stageGesture,
        stagedTransaction,
        replaceWithoutHistory,
        writeDraft,
        mirrorDraft,
        saveController,
        saveControllerRef,
        isOutputCurrent: (expected: { scene: DirectorScene; shotId: string }) => isDirectorOutputSnapshotCurrent(draftRef.current, expected),
    };
}

export type DirectorSceneSession = ReturnType<typeof useDirectorSceneSession>;

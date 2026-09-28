import { useEffect, useRef } from "react";

import { blocksDirectorShortcut, resolveDirectorShortcut, type DirectorShortcutAction } from "@/lib/zhiying/director/director-shortcuts";
import type { DirectorObject, DirectorLight } from "@/lib/zhiying/director/types";

/** 导演台全局快捷键：全屏浮层挂在 window；焦点落在交互控件内时交还给该控件。 */
export function useDirectorShortcuts(input: {
    open: boolean;
    historyLength: number;
    futureLength: number;
    selectedObject: DirectorObject | null;
    selectedLight: DirectorLight | null;
    selectedObjectId: string | null;
    selectedLightId: string | null;
    selectedBone: string | null;
    playing: boolean;
    pip: boolean;
    previewing: boolean;
    /** 掌镜激活时全局快捷键整体让位（W/E/R/Q/F/Space 都归掌镜控制器）。 */
    piloting: boolean;
    setPip: (pip: boolean) => void;
    setPreviewing: (previewing: boolean) => void;
    setTransformMode: (mode: "translate" | "rotate" | "scale") => void;
    setSelectedObjectId: (id: string | null) => void;
    setSelectedLightId: (id: string | null) => void;
    setSelectedBone: (bone: string | null) => void;
    setPlaying: (playing: boolean) => void;
    /** F 聚焦：框取当前选中物/灯光，无选中框取场景原点。返回是否确实执行了聚焦。 */
    onFocus: () => boolean;
    undo: () => void;
    redo: () => void;
    removeObject: (id: string) => void;
    removeLight: (id: string) => void;
    updateObject: (id: string, patch: Partial<DirectorObject>) => void;
}) {
    const { open } = input;
    const pilotingRef = useRef(input.piloting);
    pilotingRef.current = input.piloting;
    const runShortcut = (action: DirectorShortcutAction): boolean => {
        switch (action.kind) {
            case "transform-mode": input.setTransformMode(action.mode); return true;
            case "delete-selected":
                if (input.selectedObject) { input.removeObject(input.selectedObject.id); return true; }
                if (input.selectedLight) { input.removeLight(input.selectedLight.id); return true; }
                return false;
            case "undo": if (!input.historyLength) return false; input.undo(); return true;
            case "redo": if (!input.futureLength) return false; input.redo(); return true;
            case "toggle-visibility": if (!input.selectedObject) return false; input.updateObject(input.selectedObject.id, { visible: !input.selectedObject.visible }); return true;
            // Esc 优先退成片预演（看片态）；不在预演才轮到取消选择。
            case "deselect": if (input.previewing) { input.setPreviewing(false); return true; } if (!input.selectedObjectId && !input.selectedLightId && !input.selectedBone) return false; input.setSelectedObjectId(null); input.setSelectedLightId(null); input.setSelectedBone(null); return true;
            case "focus": return input.onFocus();
            case "toggle-play": input.setPlaying(!input.playing); return true;
            case "toggle-pip": input.setPip(!input.pip); return true;
        }
    };
    const runShortcutRef = useRef(runShortcut);
    runShortcutRef.current = runShortcut;
    useEffect(() => {
        if (!open) return;
        const onKeyDown = (event: KeyboardEvent) => {
            // 掌镜独占键盘：Esc 由控制器/锁丢失退出，其余键位一律不进全局快捷键。
            if (pilotingRef.current) return;
            const action = resolveDirectorShortcut({ key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, altKey: event.altKey, isInteractiveTarget: blocksDirectorShortcut(event.target) });
            if (!action) return;
            if (runShortcutRef.current(action)) event.preventDefault();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [open]);
}

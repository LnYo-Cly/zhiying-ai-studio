import { useRef } from "react";

import { directorPathAcceptPoint, type DirectorPathDrawMode } from "@/lib/zhiying/director/director-path-draw";
import type { DirectorVec3 } from "@/lib/zhiying/director/types";
import { useDirectorWorkbenchStore } from "./workbench-store";

type PathDrawSessionActions = {
    commitDrawnPath: (objectId: string, points: DirectorVec3[]) => boolean;
};

type ToastSink = { add: (input: { title: string; type: string }) => void };

/**
 * 轨道画法会话：画线目标在会话开始时锁定（之后才允许改选），采样走阈值入队，
 * 完成时交给 action 层落关键帧。会话态全在 workbench store，不持久化。
 */
export function useDirectorPathDrawSession(actions: PathDrawSessionActions, toast: ToastSink) {
    const pathDrawMode = useDirectorWorkbenchStore((state) => state.pathDrawMode);
    const pathDrawPoints = useDirectorWorkbenchStore((state) => state.pathDrawPoints);
    const setPathDrawMode = useDirectorWorkbenchStore((state) => state.setPathDrawMode);
    const setPathDrawPoints = useDirectorWorkbenchStore((state) => state.setPathDrawPoints);
    const pathDrawObjectIdRef = useRef<string | null>(null);

    const handlePathDrawPoint = (point: DirectorVec3) => {
        const current = useDirectorWorkbenchStore.getState();
        if (!current.pathDrawMode) return;
        if (directorPathAcceptPoint(current.pathDrawPoints, point)) setPathDrawPoints([...current.pathDrawPoints, point]);
    };

    const handlePathDrawFinish = () => {
        const objectId = pathDrawObjectIdRef.current;
        pathDrawObjectIdRef.current = null;
        const committed = objectId ? actions.commitDrawnPath(objectId, pathDrawPoints) : false;
        if (!committed && pathDrawPoints.length > 1) toast.add({ title: "轨道点数不足，未生成轨道", type: "warning" });
        setPathDrawMode(null);
    };

    const handlePathDrawCancel = () => {
        pathDrawObjectIdRef.current = null;
        setPathDrawMode(null);
    };

    const startPathDraw = (mode: DirectorPathDrawMode) => {
        const current = useDirectorWorkbenchStore.getState();
        if (!current.selectedObjectId) return;
        pathDrawObjectIdRef.current = current.selectedObjectId;
        setPathDrawMode(mode);
    };

    return { pathDrawMode, pathDrawPoints, startPathDraw, handlePathDrawPoint, handlePathDrawFinish, handlePathDrawCancel };
}

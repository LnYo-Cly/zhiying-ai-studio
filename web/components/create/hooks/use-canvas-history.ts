"use client";

import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import type { WorkflowDocument } from "@/lib/zhiying/workflow-model";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import type { WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";

export function useCanvasHistory({ workflow, worldbook, setWorkflow, setWorldbook, setBanner, setBannerAction }: { workflow: WorkflowDocument; worldbook: WorldbookDocument; setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>; setWorldbook: Dispatch<SetStateAction<WorldbookDocument>>; setBanner: (value: string) => void; setBannerAction?: (value: null | { kind: "redo"; label: string }) => void }) {
  const [canvasUndoStack, setCanvasUndoStack] = useState<WorkspaceSnapshot[]>([]);
  const [canvasRedoStack, setCanvasRedoStack] = useState<WorkspaceSnapshot[]>([]);

  // 千节点性能 L0：进 completeConnection 等 useCallback 依赖链。
  // 快照栈上限 100（Kimu useTimeline 同款）：录制为显式 pushCanvasSnapshot 调用，
  // 非订阅式——undo/redo 的 setWorkflow 应用路径不会触发录制，无回环面。
  const pushCanvasSnapshot = useCallback(() => {
    setCanvasUndoStack((current) => [...current, { workflow, worldbook }].slice(-100));
    setCanvasRedoStack([]);
  }, [workflow, worldbook, setCanvasUndoStack, setCanvasRedoStack]);

  function undoCanvasOp() {
    const previous = canvasUndoStack.at(-1);
    if (!previous) return;
    setCanvasRedoStack((current) => [...current, { workflow, worldbook }].slice(-100));
    setWorkflow(previous.workflow); setWorldbook(previous.worldbook); setCanvasUndoStack((current) => current.slice(0, -1)); setBanner("已撤销。"); setBannerAction?.({ kind: "redo", label: "重做" });
  }

  function redoCanvasOp() {
    const next = canvasRedoStack.at(-1);
    if (!next) return;
    setCanvasUndoStack((current) => [...current, { workflow, worldbook }].slice(-100));
    setWorkflow(next.workflow); setWorldbook(next.worldbook); setCanvasRedoStack((current) => current.slice(0, -1)); setBanner("已重做。"); setBannerAction?.(null);
  }

  return { canvasUndoStack, canvasRedoStack, pushCanvasSnapshot, undoCanvasOp, redoCanvasOp };
}

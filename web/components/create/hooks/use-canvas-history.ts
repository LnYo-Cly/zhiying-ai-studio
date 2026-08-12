"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import type { WorkflowDocument } from "@/lib/zhiying/workflow-model";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import type { WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";

export function useCanvasHistory({ workflow, worldbook, setWorkflow, setWorldbook, setBanner }: { workflow: WorkflowDocument; worldbook: WorldbookDocument; setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>; setWorldbook: Dispatch<SetStateAction<WorldbookDocument>>; setBanner: (value: string) => void }) {
  const [canvasUndoStack, setCanvasUndoStack] = useState<WorkspaceSnapshot[]>([]);
  const [canvasRedoStack, setCanvasRedoStack] = useState<WorkspaceSnapshot[]>([]);

  function pushCanvasSnapshot() {
    setCanvasUndoStack((current) => [...current, { workflow, worldbook }].slice(-20));
    setCanvasRedoStack([]);
  }

  function undoCanvasOp() {
    const previous = canvasUndoStack.at(-1);
    if (!previous) return;
    setCanvasRedoStack((current) => [...current, { workflow, worldbook }]);
    setWorkflow(previous.workflow); setWorldbook(previous.worldbook); setCanvasUndoStack((current) => current.slice(0, -1)); setBanner("已撤销。");
  }

  function redoCanvasOp() {
    const next = canvasRedoStack.at(-1);
    if (!next) return;
    setCanvasUndoStack((current) => [...current, { workflow, worldbook }]);
    setWorkflow(next.workflow); setWorldbook(next.worldbook); setCanvasRedoStack((current) => current.slice(0, -1)); setBanner("已重做。");
  }

  return { canvasUndoStack, canvasRedoStack, pushCanvasSnapshot, undoCanvasOp, redoCanvasOp };
}

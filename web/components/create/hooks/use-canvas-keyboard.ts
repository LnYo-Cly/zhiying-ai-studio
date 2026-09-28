import { useEffect, type MutableRefObject } from "react";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { WorkspaceView } from "../workspace-shell";

type Args = {
  /** 画布快捷键只在 workflow 视图生效；storyboard/editing/worldbook 视图各有自己的键位（剪辑页签自带 Delete/Space/Ctrl+Z）。 */
  workspaceView: WorkspaceView;
  richTextNodeId: WorkflowNodeId | null;
  editingTextNodeId: WorkflowNodeId | null;
  connectionDraft: { nodeId: WorkflowNodeId; side: string } | null;
  menuOpen: boolean;
  zoomMenuOpen: boolean;
  canvasPanel: null | "shortcuts" | "history";
  /** 左浮层（素材库/世界书侧栏）开态：Escape 级联在 canvasPanel 之后关它。 */
  leftOpen?: boolean;
  setConnectionDraft: (value: null) => void;
  setConnectionPreview: (value: null) => void;
  setMenuOpen: (value: boolean) => void;
  setMenuAnchorNodeId: (value: null) => void;
  setMenuPosition: (value: null) => void;
  setZoomMenuOpen: (value: boolean) => void;
  setCanvasPanel: (value: null) => void;
  setLeftOpen?: (value: boolean) => void;
  setEditingTextNodeId: (value: null) => void;
  setBanner: (value: string) => void;
  closeRichTextEdit: () => void;
  clearWorkspaceSelection: () => void;
  deleteSelection: () => boolean;
  undoCanvasOp: () => void;
  redoCanvasOp: () => void;
  organizeCanvas: () => void;
  resetCanvasZoom: () => void;
  fitCanvas: () => void;
  selectAll: () => void;
  nudge: (dx: number, dy: number) => void;
  copySelection: () => void;
  pasteClipboard: () => void;
  duplicateSelection: () => void;
  /** C10：Ctrl/Cmd+G——多选成组；选中恰为单组全员时解散该组。 */
  toggleGroup: () => void;
  setMoveToolActive: (value: boolean) => void;
  followNodeId: WorkflowNodeId | null;
  setFollowNodeId: (value: null) => void;
  spacePressedRef: MutableRefObject<boolean>;
};

export function useCanvasKeyboard({
  workspaceView,
  richTextNodeId, editingTextNodeId, connectionDraft, menuOpen, zoomMenuOpen, canvasPanel, leftOpen,
  setConnectionDraft, setConnectionPreview, setMenuOpen, setMenuAnchorNodeId, setMenuPosition,
  setZoomMenuOpen, setCanvasPanel, setLeftOpen, setEditingTextNodeId, setBanner, closeRichTextEdit,
  clearWorkspaceSelection, deleteSelection, undoCanvasOp, redoCanvasOp, organizeCanvas,
  resetCanvasZoom, fitCanvas, selectAll, nudge, copySelection, pasteClipboard, duplicateSelection,
  toggleGroup, setMoveToolActive, followNodeId, setFollowNodeId, spacePressedRef,
}: Args) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (workspaceView !== "workflow") return;
      const element = event.target instanceof HTMLElement ? event.target : null;
      if (element?.tagName === "INPUT" || element?.tagName === "TEXTAREA" || element?.tagName === "SELECT" || element?.isContentEditable) return;
      if (event.code === "Space") { event.preventDefault(); spacePressedRef.current = true; return; }
      if (event.key === "Escape") {
        event.preventDefault();
        if (richTextNodeId) { closeRichTextEdit(); setBanner("已关闭展开编辑。"); }
        else if (editingTextNodeId) { setEditingTextNodeId(null); setBanner("已退出富文本编辑。"); }
        else if (connectionDraft) { setConnectionDraft(null); setConnectionPreview(null); setBanner("已取消连线。"); }
        else if (menuOpen) { setMenuOpen(false); setMenuAnchorNodeId(null); setMenuPosition(null); setBanner("已关闭节点菜单。"); }
        else if (zoomMenuOpen) setZoomMenuOpen(false);
        else if (canvasPanel) setCanvasPanel(null);
        else if (leftOpen && setLeftOpen) setLeftOpen(false);
        else if (followNodeId) { setFollowNodeId(null); setBanner("已退出跟随。"); }
        else clearWorkspaceSelection();
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && deleteSelection()) { event.preventDefault(); return; }
      const mod = event.ctrlKey || event.metaKey;
      if (mod && !event.shiftKey && event.key.toLowerCase() === "z") { event.preventDefault(); undoCanvasOp(); return; }
      if (mod && event.shiftKey && event.key.toLowerCase() === "z") { event.preventDefault(); redoCanvasOp(); return; }
      // 企业级编辑基线（ComfyUI/Figma 对齐）：全选/剪贴板/复制/微移
      if (mod && event.key.toLowerCase() === "a") { event.preventDefault(); selectAll(); return; }
      if (mod && event.key.toLowerCase() === "c") { copySelection(); return; }
      if (mod && event.key.toLowerCase() === "v") { pasteClipboard(); return; }
      if (mod && event.key.toLowerCase() === "d") { event.preventDefault(); duplicateSelection(); return; }
      if (mod && event.key.toLowerCase() === "g") { event.preventDefault(); toggleGroup(); return; }
      if (event.key.startsWith("Arrow")) {
        const step = event.shiftKey ? 10 : 1;
        const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
        const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
        if (dx || dy) { event.preventDefault(); nudge(dx, dy); return; }
      }
      if (event.altKey && event.shiftKey && event.key.toLowerCase() === "f" || event.key === "0") { event.preventDefault(); organizeCanvas(); return; }
      if (event.key === "1" && event.shiftKey) { event.preventDefault(); fitCanvas(); return; }
      if (event.key === "1") { event.preventDefault(); resetCanvasZoom(); setBanner("已恢复 100% 缩放。"); return; }
      const toolKey = event.key.toLowerCase();
      if (toolKey === "v") { setMoveToolActive(false); return; }
      if (toolKey === "h") { setMoveToolActive(true); return; }
    }
    function handleKeyUp(event: KeyboardEvent) { if (event.code === "Space") spacePressedRef.current = false; }
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => { window.removeEventListener("keydown", handleKeyDown); window.removeEventListener("keyup", handleKeyUp); spacePressedRef.current = false; };
  });
}

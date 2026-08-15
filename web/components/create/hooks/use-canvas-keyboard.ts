import { useEffect, type MutableRefObject } from "react";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";

type Args = {
  richTextNodeId: WorkflowNodeId | null;
  editingTextNodeId: WorkflowNodeId | null;
  connectionDraft: { nodeId: WorkflowNodeId; side: string } | null;
  menuOpen: boolean;
  zoomMenuOpen: boolean;
  canvasPanel: null | "shortcuts" | "history" | "characters";
  setConnectionDraft: (value: null) => void;
  setConnectionPreview: (value: null) => void;
  setMenuOpen: (value: boolean) => void;
  setMenuAnchorNodeId: (value: null) => void;
  setMenuPosition: (value: null) => void;
  setZoomMenuOpen: (value: boolean) => void;
  setCanvasPanel: (value: null) => void;
  setEditingTextNodeId: (value: null) => void;
  setBanner: (value: string) => void;
  closeRichTextEdit: () => void;
  clearWorkspaceSelection: () => void;
  deleteSelection: () => boolean;
  undoCanvasOp: () => void;
  redoCanvasOp: () => void;
  organizeCanvas: () => void;
  resetCanvasZoom: () => void;
  setMoveToolActive: (value: boolean) => void;
  followNodeId: WorkflowNodeId | null;
  setFollowNodeId: (value: null) => void;
  spacePressedRef: MutableRefObject<boolean>;
};

export function useCanvasKeyboard({
  richTextNodeId, editingTextNodeId, connectionDraft, menuOpen, zoomMenuOpen, canvasPanel,
  setConnectionDraft, setConnectionPreview, setMenuOpen, setMenuAnchorNodeId, setMenuPosition,
  setZoomMenuOpen, setCanvasPanel, setEditingTextNodeId, setBanner, closeRichTextEdit,
  clearWorkspaceSelection, deleteSelection, undoCanvasOp, redoCanvasOp, organizeCanvas,
  resetCanvasZoom, setMoveToolActive, followNodeId, setFollowNodeId, spacePressedRef,
}: Args) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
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
        else if (followNodeId) { setFollowNodeId(null); setBanner("已退出跟随。"); }
        else clearWorkspaceSelection();
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && deleteSelection()) { event.preventDefault(); return; }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") { event.preventDefault(); undoCanvasOp(); return; }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "z") { event.preventDefault(); redoCanvasOp(); return; }
      if (event.altKey && event.shiftKey && event.key.toLowerCase() === "f" || event.key === "0") { event.preventDefault(); organizeCanvas(); return; }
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

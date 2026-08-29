"use client";

import { useCallback, useRef } from "react";

import type { WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";

/**
 * 画布编辑操作（企业级基线）：全选 / 方向键微移 / 剪贴板（C/V/D）。
 * 剪贴板是画布内部结构（节点+相对偏移），跨项目粘贴时 id 全新、projectId 重写。
 */
export function useCanvasEditOps({ workflow, selectedNodeIds, setWorkflow, setSelectedNodeId, setSelectedNodeIds, setBanner, moveSelection, duplicateSelection }: {
  workflow: WorkflowDocument;
  selectedNodeIds: string[];
  setWorkflow: (updater: (current: WorkflowDocument) => WorkflowDocument) => void;
  setSelectedNodeId: (value: WorkflowNodeId | null) => void;
  setSelectedNodeIds: (value: Set<WorkflowNodeId>) => void;
  setBanner: (value: string) => void;
  /** 方向键微移（dx/dy 世界像素），由宿主接到 moveWorkflowNode。 */
  moveSelection: (dx: number, dy: number) => number;
  /** Ctrl+D 复制（宿主接 duplicateNodes，含相对布局保持）。 */
  duplicateSelection: () => WorkflowNodeId[];
}) {
  const clipboardRef = useRef<WorkflowNode[]>([]);

  const selectAll = useCallback(() => {
    const all = new Set(workflow.nodes.filter((n) => n.visible !== false).map((n) => n.id));
    setSelectedNodeIds(all);
    setBanner(`已全选 ${all.size} 个节点。`);
  }, [workflow.nodes, setSelectedNodeIds, setBanner]);

  const nudge = useCallback((dx: number, dy: number) => {
    if (!selectedNodeIds.length) return;
    const moved = moveSelection(dx, dy);
    if (moved > 0) setBanner(`已移动 ${moved} 个节点。`);
  }, [selectedNodeIds.length, moveSelection, setBanner]);

  const copy = useCallback(() => {
    const picked = workflow.nodes.filter((n) => selectedNodeIds.includes(n.id));
    if (!picked.length) return;
    clipboardRef.current = picked;
    setBanner(`已复制 ${picked.length} 个节点。`);
  }, [workflow.nodes, selectedNodeIds, setBanner]);

  const paste = useCallback(() => {
    const clip = clipboardRef.current;
    if (!clip.length) return;
    const OFFSET = 32;
    const newIds: WorkflowNodeId[] = [];
    setWorkflow((current) => {
      const nodes = [...current.nodes];
      for (const node of clip) {
        const id = `node_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}` as WorkflowNodeId;
        newIds.push(id);
        nodes.push({
          ...structuredClone(node),
          id,
          box: { ...node.box, x: node.box.x + OFFSET, y: node.box.y + OFFSET },
        });
      }
      return { ...current, nodes, updatedAt: new Date().toISOString() };
    });
    // 选中粘贴产物
    setTimeout(() => {
      setSelectedNodeIds(new Set(newIds));
      setSelectedNodeId(newIds[0] ?? null);
    }, 0);
    setBanner(`已粘贴 ${clip.length} 个节点。`);
  }, [setWorkflow, setSelectedNodeIds, setSelectedNodeId, setBanner]);

  const duplicate = useCallback(() => {
    const created = duplicateSelection();
    if (created.length) setBanner(`已复制 ${created.length} 个节点。`);
  }, [duplicateSelection, setBanner]);

  return { selectAll, nudge, copy, paste, duplicate, clipboardRef };
}

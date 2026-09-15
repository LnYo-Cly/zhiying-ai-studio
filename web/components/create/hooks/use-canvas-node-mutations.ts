import { useEffect, type Dispatch, type SetStateAction } from "react";
import {
  addWorkflowNode,
  appendNodeGroup,
  getWorkflowNode,
  removeWorkflowNode,
  type NodeGroup,
  type WorkflowDocument,
  type WorkflowNodeId,
  type WorkflowNodeKind,
  type WorkflowPoint,
} from "@/lib/zhiying/workflow-model";
import { appendCharacterLibraryNode, type CharacterLibraryEntry } from "@/lib/zhiying/character-library-static";
import { CHARACTER_LIBRARY_APPLY_EVENT } from "../canvas/canvas-menu-resource";
import { isCanvasComposerNode } from "@/components/canvas/node-local-composer-types";
import { getNodeDisplayLabel } from "../canvas/director-desk-utils";
import { getSpawnPosition, isRenderableNode } from "../canvas/canvas-utils";

type Args = {
  workflow: WorkflowDocument;
  selectedNodeId: WorkflowNodeId | null;
  selectedNode?: ReturnType<typeof getWorkflowNode>;
  menuAnchorNodeId: WorkflowNodeId | null;
  menuPosition: WorkflowPoint | null;
  composerNodeId: WorkflowNodeId | null;
  detailNodeId: WorkflowNodeId | null;
  richTextNodeId: WorkflowNodeId | null;
  editingTextNodeId: WorkflowNodeId | null;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setSelectedEdgeId: (value: null) => void;
  setComposerNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setDetailNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setRichTextNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setEditingTextNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setMenuOpen: (value: boolean) => void;
  setMenuAnchorNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setMenuPosition: Dispatch<SetStateAction<WorkflowPoint | null>>;
  setConnectionDraft: (value: null) => void;
  setBanner: (value: string) => void;
  readOnly: boolean;
  pushCanvasSnapshot: () => void;
  findFallbackSelectedNodeId: (workflow: WorkflowDocument, removedNodeId: WorkflowNodeId) => WorkflowNodeId | null;
};

export function useCanvasNodeMutations({
  workflow,
  selectedNodeId,
  selectedNode,
  menuAnchorNodeId,
  menuPosition,
  composerNodeId,
  detailNodeId,
  richTextNodeId,
  editingTextNodeId,
  setWorkflow,
  setSelectedNodeId,
  setSelectedEdgeId,
  setComposerNodeId,
  setDetailNodeId,
  setRichTextNodeId,
  setEditingTextNodeId,
  setMenuOpen,
  setMenuAnchorNodeId,
  setMenuPosition,
  setConnectionDraft,
  setBanner,
  readOnly,
  pushCanvasSnapshot,
  findFallbackSelectedNodeId,
}: Args) {
  useEffect(() => {
    if (readOnly) return;
    function handleCharacterApply(event: Event) {
      const entry = (event as CustomEvent<CharacterLibraryEntry>).detail;
      const anchorNode = menuAnchorNodeId ? getWorkflowNode(workflow, menuAnchorNodeId) : selectedNode;
      const anchorVisible = anchorNode && isRenderableNode(anchorNode) ? anchorNode : undefined;
      pushCanvasSnapshot();
      const inserted = appendCharacterLibraryNode(workflow, entry, getSpawnPosition("character", anchorVisible, workflow));
      setWorkflow(inserted.workflow);
      setSelectedNodeId(inserted.nodeId);
      setSelectedEdgeId(null);
      setComposerNodeId(null);
      setMenuOpen(false);
      setMenuAnchorNodeId(null);
      setMenuPosition(null);
      setConnectionDraft(null);
      setBanner(`已将角色 ${entry.name} 添加到画布。`);
    }
    window.addEventListener(CHARACTER_LIBRARY_APPLY_EVENT, handleCharacterApply);
    return () => window.removeEventListener(CHARACTER_LIBRARY_APPLY_EVENT, handleCharacterApply);
  }, [menuAnchorNodeId, pushCanvasSnapshot, readOnly, selectedNode, setBanner, setComposerNodeId, setConnectionDraft, setMenuAnchorNodeId, setMenuOpen, setMenuPosition, setSelectedEdgeId, setSelectedNodeId, setWorkflow, workflow]);

  function insertNode(kind: Exclude<WorkflowNodeKind, "start" | "end">) {
    pushCanvasSnapshot();
    const anchorNode = menuAnchorNodeId ? getWorkflowNode(workflow, menuAnchorNodeId) : selectedNode;
    const anchorVisible = anchorNode && isRenderableNode(anchorNode) ? anchorNode : undefined;
    const inserted = addWorkflowNode(workflow, kind, getSpawnPosition(kind, anchorVisible, workflow, menuPosition), { connectFromNodeId: anchorVisible?.id, status: "default" });
    setWorkflow(inserted.workflow);
    if (inserted.nodeId) {
      const insertedNode = getWorkflowNode(inserted.workflow, inserted.nodeId);
      setSelectedNodeId(inserted.nodeId);
      setSelectedEdgeId(null);
      setComposerNodeId(isCanvasComposerNode(insertedNode) ? inserted.nodeId : null);
      setBanner(anchorVisible ? `已从 ${anchorVisible.title} 插入 ${getNodeDisplayLabel(kind)}。` : `已插入 ${getNodeDisplayLabel(kind)}。`);
    }
    setMenuOpen(false);
    setMenuAnchorNodeId(null);
    setMenuPosition(null);
    setConnectionDraft(null);
  }

  function duplicateNode(nodeId: WorkflowNodeId) {
    duplicateNodes([nodeId]);
  }

  /** SEL-01: functional multi-duplicate so forEach doesn't drop siblings; copy content. */
  function duplicateNodes(nodeIds: WorkflowNodeId[]) {
    const unique = [...new Set(nodeIds)];
    if (!unique.length) return;
    pushCanvasSnapshot();
    let lastId: WorkflowNodeId | null = null;
    setWorkflow((current) => {
      let next = current;
      for (const nodeId of unique) {
        const node = getWorkflowNode(next, nodeId);
        if (!node || !isRenderableNode(node)) continue;
        const duplicated = addWorkflowNode(
          next,
          node.kind as Exclude<WorkflowNodeKind, "start" | "end">,
          { x: Math.min(node.box.x + 120, 1230), y: Math.min(node.box.y + 48, 820) },
          {
            title: `${node.title} 副本`,
            subtitle: node.subtitle,
            summary: node.summary,
            detail: node.detail,
            tags: [...node.tags],
            metrics: node.metrics.map((metric) => ({ ...metric })),
            preview: {
              kind: node.preview.kind,
              assets: node.preview.assets ? [...node.preview.assets] : undefined,
              text: node.preview.text,
              caption: node.preview.caption,
              scores: node.preview.scores ? node.preview.scores.map((score) => ({ ...score })) : undefined,
            },
            config: { ...node.config },
            status: "default",
            content: node.content,
          },
        );
        if (!duplicated.nodeId) continue;
        // keep duplicated card size matching source (media/text)
        next = {
          ...duplicated.workflow,
          nodes: duplicated.workflow.nodes.map((item) =>
            item.id === duplicated.nodeId
              ? { ...item, box: { ...item.box, width: node.box.width, height: node.box.height } }
              : item,
          ),
        };
        lastId = duplicated.nodeId;
      }
      return next;
    });
    if (lastId) {
      setSelectedNodeId(lastId);
      setSelectedEdgeId(null);
      setConnectionDraft(null);
      setBanner(unique.length > 1 ? `已复制 ${unique.length} 个节点。` : "已复制节点。");
    }
  }

  function deleteNodeById(nodeId: WorkflowNodeId) {
    const node = getWorkflowNode(workflow, nodeId);
    if (!node || !isRenderableNode(node)) return;
    pushCanvasSnapshot();
    const next = removeWorkflowNode(workflow, nodeId);
    setWorkflow(next);
    if (selectedNodeId === nodeId) setSelectedNodeId(findFallbackSelectedNodeId(next, nodeId));
    if (detailNodeId === nodeId) setDetailNodeId(null);
    if (richTextNodeId === nodeId) setRichTextNodeId(null);
    if (editingTextNodeId === nodeId) setEditingTextNodeId(null);
    if (composerNodeId === nodeId) setComposerNodeId(null);
    setBanner(`已删除节点 ${node.title}。`);
  }

  // 多选操作栏（§11.22.5）：选中节点整理为左对齐一列。
  function arrangeSelectedNodes(nodeIds: WorkflowNodeId[]) {
    const members = workflow.nodes.filter((node) => nodeIds.includes(node.id) && isRenderableNode(node));
    if (members.length < 2) return;
    pushCanvasSnapshot();
    const left = Math.min(...members.map((node) => node.box.x));
    const top = Math.min(...members.map((node) => node.box.y));
    const ordered = [...members].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
    const moves = new Map<WorkflowNodeId, { x: number; y: number }>();
    let y = top;
    for (const node of ordered) { moves.set(node.id, { x: left, y }); y += node.box.height + 48; }
    setWorkflow({ ...workflow, updatedAt: new Date().toISOString(), nodes: workflow.nodes.map((node) => { const move = moves.get(node.id); return move ? { ...node, box: { ...node.box, x: move.x, y: move.y } } : node; }) });
    setBanner(`已排列 ${ordered.length} 个节点。`);
  }

  // 多选操作栏：把选中节点收进一个 NodeGroup（类型早已存在于 workflow 模型）。
  // appendNodeGroup 保证平面单归属——已在其它组的成员先移出，空组顺带收掉。
  function groupSelectedNodes(nodeIds: WorkflowNodeId[]) {
    const members = nodeIds.filter((id) => { const node = getWorkflowNode(workflow, id); return node ? isRenderableNode(node) : false; });
    if (members.length < 2) return;
    const groups = workflow.groups ?? [];
    const group: NodeGroup = { id: `grp_${Date.now().toString(36)}`, title: `分组 ${groups.length + 1}`, nodeIds: [...members], collapsed: false };
    pushCanvasSnapshot();
    setWorkflow(appendNodeGroup(workflow, group));
    setBanner(`已创建 ${group.title}（${members.length} 个节点）。`);
  }

  return { insertNode, duplicateNode, duplicateNodes, deleteNodeById, arrangeSelectedNodes, groupSelectedNodes };
}

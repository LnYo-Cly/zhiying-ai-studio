import { useMemo } from "react";
import { getWorkflowEdge, getWorkflowNode, getWorkflowVisibleEdges, getWorkflowVisibleNodes, pruneGroupMemberships, removeWorkflowEdge, type WorkflowEdgeId, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { isPortableWorkflowFilename } from "@/lib/zhiying/workflow-portable-io";
import type { AgentMentionItem } from "@/components/agent/agent-panel";
import { buildOutputMentionItems } from "@/components/canvas/composer-mention-sources";
import { getTextPreview } from "@/components/canvas/node-local-composer-types";
import { canvasHelp, nodeKindMeta } from "../canvas/canvas-types";
import { findFallbackSelectedNodeId, getNodeTitle } from "../canvas/director-desk-utils";
import { isRenderableNode } from "../canvas/canvas-utils";
import type { AgentWorkspace } from "./use-agent-workspace";
import { useCanvasKeyboard } from "./use-canvas-keyboard";
import { useCanvasNodeMutations } from "./use-canvas-node-mutations";
import { usePileCommandEvents } from "./canvas-pile-actions";
import { useCanvasSelection } from "./use-canvas-selection";
import { useCanvasEditOps } from "./use-canvas-edit-ops";
import { moveWorkflowNode } from "../canvas/canvas-utils";
import { useWorkspaceActions } from "./use-workspace-actions";
import type { CanvasWorkspaceRuntime } from "./use-canvas-workspace-runtime";
import type { CanvasWorkspaceSetup } from "./use-canvas-workspace-setup";

export function useCanvasWorkspaceCommands(setup: CanvasWorkspaceSetup, runtime: CanvasWorkspaceRuntime, agent: AgentWorkspace) {
  const { workflow, worldbook, selectedNodeId, selectedEdgeId, selectedNodeIds, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setSelectedNodeIds, setConnectionDraft, setConnectionPreview, setComposerNodeId, setEditingTextNodeId, setDetailNodeId, setRichTextNodeId, setRichTextReturnMode, setMenuOpen, setMenuAnchorNodeId, setMenuPosition, setQuickConnect, setContextMenu, setBanner, setWorkspaceView, setAgentOpen, setMobileLeftOpen, setMobileAgentOpen, setWorldbookSelectedId, canvasViewportRef, canvasZoomRef, canvasPanRef, suppressCanvasClickRef, suppressNodeClickRef, connectionDraft, connectionPreview, menuOpen, zoomMenuOpen, canvasPanel, richTextNodeId, editingTextNodeId, detailNodeId, composerNodeId, panelNodeId, worldbookSelectedId } = setup;
  const selectedNode = selectedNodeId ? getWorkflowNode(workflow, selectedNodeId) : undefined;
  // 千节点性能 L0：派生集合必须 useMemo——裸调用每渲染产新数组，下游全部 memo
  // （nodeMap/agentMentionItems/边层/节点卡）跟着失效，banner 消退也全树重渲。
  const visibleNodes = useMemo(() => getWorkflowVisibleNodes(workflow), [workflow]);
  const visibleEdges = useMemo(() => getWorkflowVisibleEdges(workflow), [workflow]);
  const nodeMap = useMemo(() => new Map(visibleNodes.map((node) => [node.id, node] as const)), [visibleNodes]);
  const selectedEdge = selectedEdgeId ? getWorkflowEdge(workflow, selectedEdgeId) : undefined;
  const detailNode = detailNodeId ? getWorkflowNode(workflow, detailNodeId) : null;
  const richTextNode = richTextNodeId ? getWorkflowNode(workflow, richTextNodeId) : null;
  const panelNode = panelNodeId ? getWorkflowNode(workflow, panelNodeId) : null;
  const selectedWorldbookEntry = worldbook.entries.find((entry) => entry.id === worldbookSelectedId);
  const agentTargetTitle = selectedNode?.title ?? selectedWorldbookEntry?.title ?? null;
  const displayedEdges = useMemo(() => (setup.hideEdges ? [] : visibleEdges), [setup.hideEdges, visibleEdges]);
  // B9 组折叠：折叠组成员与其边只从渲染面剔除——nodeMap/workflow 保持完整
  // （边端点解析、组框几何、Agent mention 列表都还需要全量）。
  const collapsedMemberIds = useMemo(() => {
    const set = new Set<WorkflowNodeId>();
    for (const group of workflow.groups ?? []) if (group.collapsed) for (const id of group.nodeIds) set.add(id);
    return set;
  }, [workflow.groups]);
  const stageVisibleNodes = useMemo(() => (collapsedMemberIds.size ? visibleNodes.filter((node) => !collapsedMemberIds.has(node.id)) : visibleNodes), [visibleNodes, collapsedMemberIds]);
  const stageVisibleEdges = useMemo(() => (collapsedMemberIds.size ? visibleEdges.filter((edge) => !collapsedMemberIds.has(edge.source.nodeId) && !collapsedMemberIds.has(edge.target.nodeId)) : visibleEdges), [visibleEdges, collapsedMemberIds]);
  const stageDisplayedEdges = useMemo(() => (collapsedMemberIds.size ? displayedEdges.filter((edge) => !collapsedMemberIds.has(edge.source.nodeId) && !collapsedMemberIds.has(edge.target.nodeId)) : displayedEdges), [displayedEdges, collapsedMemberIds]);
  // 「隐藏连线」只藏既有边：拖线中的 draft 预览不被过滤——正在连线的人必须看见自己的线（LibTV §13）。
  const displayedConnectionPreview = connectionPreview;
  const statusLine = connectionDraft ? `${connectionDraft.side === "output" ? "输出" : "输入"} · ${getNodeTitle(workflow, connectionDraft.nodeId)}${connectionDraft.replaceEdgeId ? " · 重连" : ""}` : setup.banner;
  const showStatusLine = Boolean(statusLine) && statusLine !== canvasHelp;
  const { modelCatalog } = agent;
  // W2b @四类：节点/资产/参数（模型档）/生成物；世界书保留为既有附加类。
  // @ 面板的 source/描述/缩略图取现有字段（节点 preview.assets + 文本正文预览、资产 uri/notes），不伪造版本或文件数。
  const agentMentionItems = useMemo<AgentMentionItem[]>(() => [
    ...visibleNodes.map((node) => ({ id: node.id, label: node.title, kind: nodeKindMeta[node.kind].label, source: "node", description: getTextPreview(node) || undefined, previewUrl: node.preview.assets?.[0] })),
    ...runtime.assetLibrary.referenceImages.map((asset) => ({ id: asset.id, label: asset.label, kind: asset.role === "scene-background" ? "场景" : asset.role === "style" ? "风格" : "资产", source: "asset", description: asset.notes || undefined, previewUrl: asset.uri })),
    ...worldbook.entries.map((entry) => ({ id: entry.id, label: entry.title, kind: "世界书", source: "asset" })),
    ...buildOutputMentionItems(visibleNodes).map((item) => ({ id: item.id, label: item.label, kind: "生成物", source: "output" })),
    ...modelCatalog.filter((model) => model.enabled).map((model) => ({ id: model.id, label: model.displayName + (typeof model.creditCost === "number" ? `（${model.creditCost}积分/次）` : "") + (model.minModelTier && model.minModelTier !== "free" ? ` 🔒${model.minModelTier}` : ""), kind: "参数", source: "param" })),
  ], [runtime.assetLibrary.referenceImages, visibleNodes, worldbook.entries, modelCatalog]);

  const workspaceActions = useWorkspaceActions({ workflow, visibleNodes, worldbook, assetLibrary: runtime.assetLibrary, setWorkflow: setup.setWorkflowSynced, setWorldbook: setup.setWorldbookSynced, dispatchCollabOp: setup.dispatch, setSelectedNodeId, setSelectedEdgeId, setConnectionDraft, setConnectionPreview, setWorldbookSelectedId, setWorkspaceView, setAgentOpen, setMobileLeftOpen, setMobileAgentOpen, setAgentFocusToken: agent.setAgentFocusToken, setFollowNodeId: setup.setFollowNodeId, setAgentPresetMentionIds: setup.setAgentPresetMentionIds, setBanner, pushCanvasSnapshot: setup.pushCanvasSnapshot, getCanvasCenterPoint: setup.getCanvasCenterPoint, toCanvasPoint: setup.toCanvasPoint, locateNode, fitCanvas: setup.fitCanvas });
  const nodeMutations = useCanvasNodeMutations({ workflow, selectedNodeId, selectedNode, menuAnchorNodeId: setup.menuAnchorNodeId, menuPosition: setup.menuPosition, composerNodeId, detailNodeId, richTextNodeId, editingTextNodeId, setWorkflow: setup.setWorkflowSynced, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setDetailNodeId, setRichTextNodeId, setEditingTextNodeId, setMenuOpen, setMenuAnchorNodeId, setMenuPosition, setConnectionDraft, setBanner, readOnly: setup.launch.readOnly, pushCanvasSnapshot: setup.pushCanvasSnapshot, findFallbackSelectedNodeId });
  const { duplicateNode, duplicateNodes, deleteNodeById } = nodeMutations;
  // 企业级编辑基线（P-ux）：全选/微移/剪贴板——moveSelection 用 moveWorkflowNode 批量
  const selectedIdList = [...selectedNodeIds];
  const editOps = useCanvasEditOps({
    workflow, selectedNodeIds: selectedIdList,
    setWorkflow: setup.setWorkflowSynced,
    setSelectedNodeId, setSelectedNodeIds, setBanner,
    moveSelection: (dx, dy) => {
      let moved = 0;
      setup.setWorkflowSynced((current) => {
        let next = current;
        for (const id of selectedIdList) {
          const node = next.nodes.find((n) => n.id === id);
          if (!node) continue;
          next = moveWorkflowNode(next, id, { x: node.box.x + dx, y: node.box.y + dy });
          moved += 1;
        }
        return moved ? { ...next, updatedAt: new Date().toISOString() } : current;
      });
      return moved;
    },
    duplicateSelection: () => {
      duplicateNodes(selectedIdList as WorkflowNodeId[]);
      return selectedIdList as WorkflowNodeId[];
    },
  });
  const selection = useCanvasSelection({ workflow, selectedNodeId, setSelectedNodeIds, canvasViewportRef, canvasZoomRef, canvasPanRef, suppressCanvasClickRef, suppressNodeClickRef, setSelectedNodeId, setSelectedEdgeId, setMenuOpen, setMenuAnchorNodeId, setMenuPosition, setConnectionDraft, setConnectionPreview, setQuickConnect, setComposerNodeId, setPanelNodeId: setup.setPanelNodeId, panelNodeId: setup.panelNodeId, followNodeId: setup.followNodeId, setFollowNodeId: setup.setFollowNodeId, setEditingTextNodeId, setDetailNodeId, setRichTextNodeId, setRichTextReturnMode, setContextMenu, getCanvasPoint: setup.toCanvasPoint, onClearCanvas: workspaceActions.clearCanvas, onDuplicateNode: duplicateNode, onDeleteNode: deleteNodeById, setWorkflowSynced: setup.setWorkflowSynced, onOrganize: setup.organizeCanvas, onUndo: setup.undoCanvasOp, onRedo: setup.redoCanvasOp, readOnly: setup.launch.readOnly });
  const { clearWorkspaceSelection, selectNode } = selection;
  const closeRichTextEdit = () => runtime.closeRichTextEdit(setup.richTextReturnMode);
  // 折叠/堆叠共用：把刚隐藏的成员清出选中态。
  function clearHiddenSelection(hidden: ReadonlySet<WorkflowNodeId>) {
    if (selectedNodeId && hidden.has(selectedNodeId)) setSelectedNodeId(null);
    if (selectedNodeIds.size) setSelectedNodeIds(new Set([...selectedNodeIds].filter((id) => !hidden.has(id))));
  }
  // SEL-04：折叠/展开/解散/改名统一入口；折叠时顺带清掉对已隐藏成员的选中。
  function handleGroupAction(groupId: string, action: "collapse" | "expand" | "dissolve" | "rename" | "connect", title?: string) {
    if (action === "connect") { nodeMutations.connectGroupToSelectedNode(groupId, selectedNodeId); return; }
    if (action === "collapse") {
      const group = (workflow.groups ?? []).find((item) => item.id === groupId);
      nodeMutations.setGroupCollapsedById(groupId, true);
      if (group) clearHiddenSelection(new Set(group.nodeIds));
      return;
    }
    if (action === "expand") { nodeMutations.setGroupCollapsedById(groupId, false); return; }
    if (action === "dissolve") { nodeMutations.dissolveGroupById(groupId); return; }
    if (action === "rename" && title) nodeMutations.renameGroupById(groupId, title);
  }
  // C11：OS 文件落画布优先——.zhiying.json 走工作流便携包导入，其余文件建媒体/文本节点于落点；
  // 无文件回落到既有资产 payload（application/x-zhiying-asset）。
  function handleCanvasDrop(event: React.DragEvent<HTMLDivElement>) {
    const file = event.dataTransfer.files?.[0];
    if (file) {
      event.preventDefault();
      if (isPortableWorkflowFilename(file.name)) {
        if (!setup.launch.readOnly) void workspaceActions.importWorkflow(file);
        return;
      }
      runtime.createNodeFromFile(file, setup.toCanvasPoint(event.clientX, event.clientY));
      return;
    }
    workspaceActions.handleCanvasDrop(event);
  }
  useCanvasKeyboard({ workspaceView: setup.workspaceView, richTextNodeId, editingTextNodeId, connectionDraft, menuOpen, zoomMenuOpen, canvasPanel, leftOpen: setup.leftOpen, setConnectionDraft, setConnectionPreview, setMenuOpen, setMenuAnchorNodeId, setMenuPosition, setZoomMenuOpen: setup.setZoomMenuOpen, setCanvasPanel: setup.setCanvasPanel, setLeftOpen: setup.setLeftOpen, setEditingTextNodeId, closeRichTextEdit, clearWorkspaceSelection, deleteSelection, undoCanvasOp: setup.undoCanvasOp, redoCanvasOp: setup.redoCanvasOp, organizeCanvas: setup.organizeCanvas, resetCanvasZoom: setup.resetCanvasZoom, fitCanvas: setup.fitCanvas, selectAll: editOps.selectAll, nudge: editOps.nudge, copySelection: editOps.copy, pasteClipboard: editOps.paste, duplicateSelection: editOps.duplicate, toggleGroup: () => nodeMutations.toggleGroupSelection(selectedIdList), setMoveToolActive: setup.setMoveToolActive, followNodeId: setup.followNodeId, setFollowNodeId: setup.setFollowNodeId, spacePressedRef: setup.spacePressedRef });
  // Agent 预置 mention：跟随态绑定跟随节点（跟踪单选），否则用「添加到Chat」注入的多选。
  const agentPresetMentions = useMemo(() => {
    const ids = setup.followNodeId ? [setup.followNodeId] : setup.agentPresetMentionIds;
    return ids.map((id) => agentMentionItems.find((item) => item.id === id)).filter((item): item is AgentMentionItem => Boolean(item));
  }, [agentMentionItems, setup.followNodeId, setup.agentPresetMentionIds]);

  function locateNode(nodeId: WorkflowNodeId) {
    if (!getWorkflowNode(workflow, nodeId) || !canvasViewportRef.current) return;
    selectNode(nodeId);
    setup.scrollNodesIntoView(workflow, [nodeId]);
  }

  // G2 ③ 堆叠命令总线：多选栏「堆叠」/ 画廊成员定位 / 整堆送 Agent
  // （事件面与语义见 canvas-pile-actions；成员收堆后同折叠一样清出选中态）。
  usePileCommandEvents({
    workflow,
    setWorkflow: setup.setWorkflowSynced,
    pushCanvasSnapshot: setup.pushCanvasSnapshot,
    setBanner,
    sendSelectionToChat: workspaceActions.sendSelectionToChat,
    locateNode,
    onPiled: (memberIds) => clearHiddenSelection(new Set(memberIds)),
  });

  // 边悬浮删除控件指定了目标边；不能先 selectEdge 再走 deleteSelection——
  // deleteSelection 读的是渲染闭包里的 selectedEdgeId（本 tick 仍为旧值），
  // 会错落到节点/多选分支把选中节点删掉。
  function deleteEdgeById(edgeId: WorkflowEdgeId) {
    const edge = getWorkflowEdge(workflow, edgeId);
    if (!edge) return false;
    setup.pushCanvasSnapshot();
    setWorkflow((current) => removeWorkflowEdge(current, edge.id));
    setSelectedEdgeId(null); setSelectedNodeId(edge.source.nodeId); setConnectionDraft(null); setBanner(`已删除连线 ${edge.label}。`);
    return true;
  }

  function deleteSelection() {
    if (selectedEdgeId && selectedEdge) return deleteEdgeById(selectedEdge.id);
    if (selectedNodeIds.size > 1) {
      setup.pushCanvasSnapshot();
      const ids = new Set(selectedNodeIds);
      setWorkflow((current) => pruneGroupMemberships({
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.filter((node) => !ids.has(node.id)),
        edges: current.edges.filter((edge) => !ids.has(edge.source.nodeId) && !ids.has(edge.target.nodeId)),
      }, ids));
      setSelectedNodeId(null); setSelectedNodeIds(new Set()); setSelectedEdgeId(null);
      setBanner(`已删除 ${ids.size} 个节点。`);
      return true;
    }
    if (selectedNodeId && selectedNode && isRenderableNode(selectedNode)) { deleteNodeById(selectedNode.id); return true; }
    return false;
  }

  return { ...agent, ...workspaceActions, ...nodeMutations, ...selection, handleCanvasDrop, handleGroupAction, visibleNodes, visibleEdges, displayedEdges, displayedConnectionPreview, stageVisibleNodes, stageVisibleEdges, stageDisplayedEdges, statusLine, showStatusLine, selectedNode, selectedEdge, detailNode, richTextNode, panelNode, selectedWorldbookEntry, agentTargetTitle, agentMentionItems, agentPresetMentions, followNodeId: setup.followNodeId, closeRichTextEdit, locateNode, deleteSelection, deleteEdgeById, isCanvasEmpty: visibleNodes.length === 0, nodeMap };
}

export type CanvasWorkspaceCommands = ReturnType<typeof useCanvasWorkspaceCommands>;

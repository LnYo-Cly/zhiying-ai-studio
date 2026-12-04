import type { Dispatch, SetStateAction } from "react";
import {
  addWorkflowNode,
  normalizeDirectorRoute,
  pruneGroupMemberships,
  type WorkflowDocument,
  type WorkflowNodeId,
  type WorkflowNodeKind,
  type WorkflowPoint, connectWorkflowNodes } from "@/lib/zhiying/workflow-model";
import { parsePortableWorkflow, portableWorkflowFilename, serializePortableWorkflow } from "@/lib/zhiying/workflow-portable-io";
import type { Route } from "@/lib/zhiying/route-editor";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { WorldbookDocument, WorldbookEntry } from "@/lib/zhiying/worldbook-model";
import { getSpawnPosition, isRenderableNode } from "../canvas/canvas-utils";
import { sameDirectorRoute } from "../canvas/director-desk-utils";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";

type Args = {
  workflow: WorkflowDocument;
  visibleNodes: WorkflowNode[];
  worldbook: WorldbookDocument;
  assetLibrary: AssetLibrary;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setWorldbook: Dispatch<SetStateAction<WorldbookDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setSelectedEdgeId: (value: null) => void;
  setConnectionDraft: (value: null) => void;
  setConnectionPreview: (value: null) => void;
  setWorldbookSelectedId: (value: string | null) => void;
  setWorkspaceView: (value: "workflow" | "editing" | "worldbook") => void;
  setAgentOpen: (value: boolean) => void;
  setMobileLeftOpen: (value: boolean) => void;
  setMobileAgentOpen: (value: boolean) => void;
  setAgentFocusToken: Dispatch<SetStateAction<number>>;
  setFollowNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setAgentPresetMentionIds: Dispatch<SetStateAction<WorkflowNodeId[]>>;
  setBanner: (value: string) => void;
  /** 协作 P1：本地乐观 apply + WS 广播；缺省（未连上）回落 setWorkflow 路径。 */
  dispatchCollabOp?: (ops: readonly import("@/lib/zhiying/collab/collab-ops").CollabOp[]) => void;
  pushCanvasSnapshot: () => void;
  getCanvasCenterPoint: () => WorkflowPoint;
  toCanvasPoint: (clientX: number, clientY: number) => WorkflowPoint;
  locateNode: (nodeId: WorkflowNodeId) => void;
  fitCanvas?: (doc?: WorkflowDocument) => void;
};

export function useWorkspaceActions({
  workflow, visibleNodes, worldbook, assetLibrary,
  setWorkflow, setWorldbook, setSelectedNodeId, setSelectedEdgeId, setConnectionDraft,
  setConnectionPreview, setWorldbookSelectedId, setWorkspaceView, setAgentOpen,
  setMobileLeftOpen, setMobileAgentOpen, setAgentFocusToken, setFollowNodeId, setAgentPresetMentionIds,
  setBanner, dispatchCollabOp, pushCanvasSnapshot,
  getCanvasCenterPoint, toCanvasPoint, locateNode, fitCanvas,
}: Args) {
  function selectWorldbookEntry(id: string) {
    setWorldbookSelectedId(id);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setBanner(`已定位世界书条目 ${worldbook.entries.find((entry) => entry.id === id)?.title ?? ""}。`);
  }

  function createWorldbookEntry(entry: WorldbookEntry) {
    if (dispatchCollabOp) dispatchCollabOp([{ op: "worldbook-upsert", entry }]);
    else setWorldbook((current) => ({ ...current, entries: [...current.entries, entry], updatedAt: new Date().toISOString() }));
    setWorldbookSelectedId(entry.id);
    setWorkspaceView("worldbook");
    setBanner(`已新增世界书条目 ${entry.title}。`);
  }

  function updateWorldbookEntry(entry: WorldbookEntry) {
    if (dispatchCollabOp) dispatchCollabOp([{ op: "worldbook-upsert", entry }]);
    else setWorldbook((current) => ({ ...current, entries: current.entries.map((item) => item.id === entry.id ? entry : item), updatedAt: new Date().toISOString() }));
  }

  function deleteWorldbookEntry(id: string) {
    const entry = worldbook.entries.find((item) => item.id === id);
    if (!entry || !window.confirm(`删除世界书条目“${entry.title}”？`)) return;
    if (dispatchCollabOp) dispatchCollabOp([{ op: "worldbook-delete", entryId: id }]);
    else setWorldbook((current) => ({ ...current, entries: current.entries.filter((item) => item.id !== id), updatedAt: new Date().toISOString() }));
    setWorldbookSelectedId(null);
    setBanner(`已删除世界书条目 ${entry.title}。`);
  }

  function handleDirectorRouteChange(nodeId: WorkflowNodeId, route: Route | null) {
    const normalized = route === null ? null : normalizeDirectorRoute(route);
    if (route !== null && !normalized) return setBanner("3D-BOX 路线数据无效，未保存到画布。");
    if (dispatchCollabOp && workflow.nodes.some((node) => node.id === nodeId && node.kind === "director" && !sameDirectorRoute(node.directorRoute ?? null, normalized))) {
      dispatchCollabOp([{ op: "prop-patch", nodeId, pointer: "/directorRoute", value: normalized ?? null }]);
      return;
    }
    setWorkflow((current) => {
      let changed = false;
      const nodes = current.nodes.map((node) => {
        if (node.id !== nodeId || node.kind !== "director" || sameDirectorRoute(node.directorRoute ?? null, normalized)) return node;
        changed = true;
        return { ...node, directorRoute: normalized ?? undefined };
      });
      return changed ? { ...current, updatedAt: new Date().toISOString(), nodes } : current;
    });
  }

  function updateProjectTitle(nextTitle: string) {
    const title = nextTitle.trim() || "未命名工作区";
    if (dispatchCollabOp && workflow.title !== title) {
      dispatchCollabOp([{ op: "doc-patch", field: "title", value: title }]);
    } else {
      setWorkflow((current) => current.title === title ? current : { ...current, title, updatedAt: new Date().toISOString() });
    }
    setBanner(`已将项目命名为 ${title}。`);
  }

  function clearCanvas() {
    if (visibleNodes.length && !window.confirm("清空当前画布中的所有节点和连线？")) return;
    if (visibleNodes.length || workflow.edges.length) pushCanvasSnapshot();
    setWorkflow((current) => {
      const removedIds = new Set(current.nodes.filter((node) => node.visible !== false).map((node) => node.id));
      return pruneGroupMemberships({ ...current, prompt: "", updatedAt: new Date().toISOString(), nodes: current.nodes.filter((node) => node.visible === false), edges: [] }, removedIds);
    });
    setSelectedNodeId(null); setSelectedEdgeId(null); setConnectionDraft(null); setConnectionPreview(null);
    setBanner("已清空画布。可以双击空白处添加节点。");
  }

  function exportWorkflow() {
    const payload = serializePortableWorkflow(workflow, worldbook);
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = portableWorkflowFilename(workflow.title);
    anchor.click();
    URL.revokeObjectURL(url);
    setBanner("工作流便携包（.zhiying.json）已导出。");
  }

  async function importWorkflow(file: File) {
    let raw = "";
    try {
      raw = await file.text();
    } catch {
      setBanner("读取工作流文件失败，请重试。");
      return;
    }
    const result = parsePortableWorkflow(raw, workflow.projectId);
    if (!result.ok) {
      setBanner(result.error);
      return;
    }
    if (visibleNodes.length && !window.confirm(`导入「${result.workflow.title}」将替换当前画布内容（可通过 Ctrl+Z 撤销），确定继续？`)) {
      return;
    }
    pushCanvasSnapshot();
    setWorkflow(result.workflow);
    if (result.worldbook) setWorldbook(result.worldbook);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setConnectionDraft(null);
    setConnectionPreview(null);
    setWorldbookSelectedId(null);
    setWorkspaceView("workflow");
    fitCanvas?.(result.workflow);
    const wbSuffix = result.worldbook ? "（含世界书）" : "";
    setBanner(`已导入工作流「${result.workflow.title}」${wbSuffix}，共 ${result.workflow.nodes.length} 个节点。`);
  }

  function createNodeFromAsset(assetId: string, point?: WorkflowPoint, opts?: { kindOverride?: WorkflowNodeKind; sourceNodeId?: WorkflowNodeId }) {
    const asset = assetLibrary.referenceImages.find((item) => item.id === assetId);
    if (!asset) return;
    const existing = visibleNodes.find((node) => node.config.assetId === asset.id);
    // 卡牌拖出（image kind 覆盖）：生成图 asset 无 role，默认会被判成 character——
    // 拖出场景必须建 image 节点。
    const kind = opts?.kindOverride ?? (asset.role === "scene-background" ? "scene" : asset.role === "style" ? "image" : "character");
    if (existing && window.confirm(`${asset.label} 已在画布中，是否复用现有节点？\n取消则创建副本。`)) return locateNode(existing.id);
    pushCanvasSnapshot();
    const result = addWorkflowNode(workflow, kind, getSpawnPosition(kind, undefined, workflow, point ?? getCanvasCenterPoint()), { title: existing ? `${asset.label} 副本` : asset.label, summary: asset.notes, config: { assetId: asset.id }, status: "active" });
    // 来源可追溯：从多图卡牌拖出时自动连 reference 边（原节点 → 新节点）。
    let next = result.workflow;
    if (opts?.sourceNodeId && result.nodeId) {
      const wired = connectWorkflowNodes(next, opts.sourceNodeId, result.nodeId, "reference");
      if (wired.edgeId) next = wired.workflow;
    }
    setWorkflow(next); setSelectedNodeId(result.nodeId ?? null); setSelectedEdgeId(null);
    setBanner(`已将资产 ${asset.label} 放入画布。`);
  }

  function handleCanvasDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const assetId = event.dataTransfer.getData("application/x-zhiying-asset");
    if (!assetId) return;
    const kindText = event.dataTransfer.getData("text/x-zhiying-asset-kind");
    const sourceNodeId = event.dataTransfer.getData("text/x-zhiying-source-node") || undefined;
    createNodeFromAsset(assetId, toCanvasPoint(event.clientX, event.clientY), {
      kindOverride: kindText === "image" ? "image" : undefined,
      sourceNodeId: sourceNodeId as WorkflowNodeId | undefined,
    });
  }

  function focusAgentOnNode(nodeId: WorkflowNodeId, locate = true, options: { follow?: boolean } = {}) {
    const node = workflow.nodes.find((item) => item.id === nodeId);
    if (!node || !isRenderableNode(node)) return;
    const follow = options.follow ?? true;
    if (locate) locateNode(nodeId); else { setSelectedNodeId(nodeId); setSelectedEdgeId(null); }
    setAgentPresetMentionIds([]);
    setFollowNodeId(follow ? nodeId : null);
    setAgentOpen(true);
    if (window.matchMedia("(max-width: 1023px)").matches) { setMobileLeftOpen(false); setMobileAgentOpen(true); }
    setAgentFocusToken((current) => current + 1);
    setBanner(follow ? `已跟随 ${node.title}，Agent 输入已引用该节点。` : `已把 ${node.title} 作为上下文交给 Agent。`);
  }

  // 多选操作栏「添加到Chat」（§11.22.5）：把选中节点一次性注入 Agent mention，不进入跟随态。
  function sendSelectionToChat(nodeIds: WorkflowNodeId[]) {
    const members = nodeIds.filter((id) => { const node = workflow.nodes.find((item) => item.id === id); return node ? isRenderableNode(node) : false; });
    if (!members.length) return;
    setFollowNodeId(null);
    setAgentPresetMentionIds(members);
    setAgentOpen(true);
    if (window.matchMedia("(max-width: 1023px)").matches) { setMobileLeftOpen(false); setMobileAgentOpen(true); }
    setAgentFocusToken((current) => current + 1);
    setBanner(`已把 ${members.length} 个节点添加到 Chat。`);
  }

  return { selectWorldbookEntry, createWorldbookEntry, updateWorldbookEntry, deleteWorldbookEntry, handleDirectorRouteChange, updateProjectTitle, clearCanvas, exportWorkflow, importWorkflow, createNodeFromAsset, handleCanvasDrop, focusAgentOnNode, sendSelectionToChat };
}

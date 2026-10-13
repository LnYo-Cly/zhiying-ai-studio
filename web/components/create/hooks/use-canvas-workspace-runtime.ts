import { useCallback, useEffect, useRef, useState } from "react";
import { emptyAssetLibrary, fetchProjectAssetLibrary } from "@/lib/zhiying/library-asset-api";
import { attachAgentToScriptListener } from "./canvas-agent-to-script";
import { attachScriptDetailOpenListener } from "./canvas-script-detail";
import { attachScriptBatchListener } from "./canvas-script-batch";
import { attachScriptActionBoardsListener } from "./canvas-script-action-boards";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import { getImageContentUrls, getWorkflowNode, syncMediaNodeBoxes } from "@/lib/zhiying/workflow-model";
import { type WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";
import type { DirectorDeskExportReceipt } from "../canvas/canvas-types";
import { useCanvasGestures } from "./use-canvas-gestures";
import { useCanvasNodeActions } from "./use-canvas-node-actions";
import { useShotQueue } from "./use-shot-queue";
import { useDirectorDesk } from "./use-director-desk";
import { useWorkspacePersistence } from "./use-workspace-persistence";
import { useWorkspaceGenerationPoller } from "./use-workspace-generation-poller";
import { useGenerationRecovery } from "./use-generation-recovery";
import type { CanvasWorkspaceSetup } from "./use-canvas-workspace-setup";
import { CANVAS_DESKTOP_FIT_ZOOM, DEFAULT_CANVAS_PAN } from "../canvas/canvas-types";

type LocalWorkspaceLoadedHandler = (workflow: CanvasWorkspaceSetup["workflow"], worldbook: CanvasWorkspaceSetup["worldbook"], snapshots: WorkspaceSnapshot[]) => void;

export function useCanvasWorkspaceRuntime({ setup, onLocalWorkspaceLoaded }: { setup: CanvasWorkspaceSetup; onLocalWorkspaceLoaded: LocalWorkspaceLoadedHandler }) {
  const { workflow, worldbook, seedWorkflow, seedWorldbook, launch, setWorkflow, setWorldbook, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setEditingTextNodeId, setRichTextNodeId, setRichTextReturnMode, setMenuOpen, setConnectionDraft, setDirectorDesk, setBanner, canvasZoomRef, canvasPanRef, canvasViewportRef, gridSnapRef, panMovedRef, dragDraft, setDragDraft, resizeDraft, setResizeDraft, panDraft, setPanDraft, setCanvasPanPosition, cancelCanvasAnimation, fitCanvas, setCanvasZoom } = setup;
  const persistence = useWorkspacePersistence({ launch, seedWorkflow, seedWorldbook, workflow, worldbook, setWorkflow, setWorldbook, setBanner, onLocalWorkspaceLoaded, cancelCanvasAnimation, collabActive: setup.collabActive });
  useGenerationRecovery({ workflow, setWorkflow: setup.setWorkflowSynced, workflowLoadedRef: persistence.workflowLoadedRef });
  const projectId = workflow.projectId;
  const [assetLibrary, setAssetLibrary] = useState<AssetLibrary>(() => emptyAssetLibrary(projectId));
  useEffect(() => {
    // 本地夹具模式（/canvas-perf）：无后端项目，资产库保持空库，不发 fetch。
    if (!projectId || launch.localFixture) return;
    let cancelled = false;
    fetchProjectAssetLibrary(projectId)
      .then((library) => { if (!cancelled) setAssetLibrary(library); })
      .catch(() => { /* 资产库拉取失败时保持空库，不阻塞画布 */ });
    return () => { cancelled = true; };
  }, [projectId, launch.localFixture]);
  const directorExportPromisesRef = useRef(new Map<string, Promise<DirectorDeskExportReceipt>>());
  const directorActions = useDirectorDesk({ workflow, workflowRef: persistence.workflowRef, setWorkflow: setup.setWorkflowSynced, setSelectedNodeId, setSelectedEdgeId, setMenuOpen, setConnectionDraft, setDirectorDesk, setBanner, exportPromises: directorExportPromisesRef.current });
  const nodeActions = useCanvasNodeActions({ workflow, setWorkflow, dispatchCollabOp: setup.dispatch, setWorkflowSynced: setup.setWorkflowSynced, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setEditingTextNodeId, setRichTextNodeId, setRichTextReturnMode, setBanner, pushCanvasSnapshot: setup.pushCanvasSnapshot, getNode: getWorkflowNode, scrollNodesIntoView: setup.scrollNodesIntoView });
  // Agent「创建分镜脚本」落画布（zhiying:agent-to-script）：建 script 节点预填剧本 + 打开详情抽屉。
  useEffect(() => attachAgentToScriptListener({ workflow, setWorkflow: setup.setWorkflowSynced, setSelectedNodeId, setDetailNodeId: setup.setDetailNodeId, setBanner }), [workflow, setWorkflow, setSelectedNodeId, setup.setDetailNodeId, setBanner]);
  // script 完整面板入口（双击卡 / 卡上「完整编辑」键）：打开详情抽屉。
  useEffect(() => attachScriptDetailOpenListener({ setSelectedNodeId, setDetailNodeId: setup.setDetailNodeId }), [setSelectedNodeId, setup.setDetailNodeId]);
  // 分镜批量队列：workspace 层挂载（关抽屉继续），spawn 监听同层。worldbook 供队列风格注入与 panel 同源。
  const shotQueue = useShotQueue({ workflow, worldbook, setBanner });
  // 卡上批量生图键：无首帧镜头进同一队列。
  useEffect(() => attachScriptBatchListener({ workflow, shotQueue, setBanner }), [workflow, shotQueue, setBanner]);
  // 卡上动作拆分键：每镜 spawn 12 宫格图片节点并连线。
  useEffect(() => attachScriptActionBoardsListener({ workflow, setWorkflow, setBanner }), [workflow, setWorkflow, setBanner]);
  useWorkspaceGenerationPoller({
    workflow,
    setBanner,
    setComposerNodeId,
    setSelectedNodeId,
    applyComposerSubmission: nodeActions.applyComposerSubmission,
    retryComposerSubmission: nodeActions.retryComposerSubmission,
  });

  // NC-01/02: media card size follows empty / composer / content states.
  useEffect(() => {
    setup.setWorkflowSynced((current) => syncMediaNodeBoxes(current));
  }, [setup.composerNodeId, setup.setWorkflowSynced, workflow.nodes.map((node) => {
    if (node.kind !== "image" && node.kind !== "video" && node.kind !== "audio") return "";
    const c = node.content;
    if (!c) return `${node.id}:empty`;
    if (c.kind === "image") return `${node.id}:${c.url || ""}:${getImageContentUrls(c.urls).join(",")}:${c.ratio || ""}`;
    if (c.kind === "video") return `${node.id}:${c.videoUrl || ""}:${c.settings?.ratio || ""}:${node.status}`;
    if (c.kind === "audio") return `${node.id}:${c.audioUrl || ""}:${node.status}`;
    return `${node.id}:${node.status}`;
  }).join("|")]);

  const onMarqueeHit = useCallback((hit: string[], additive: boolean, base: string[]): void => {
    // B9：折叠组成员不渲染也不该被框选命中（marqueeHitNodes 扫的是 workflow.nodes 全量）。
    const collapsed = new Set<string>((workflow.groups ?? []).filter((group) => group.collapsed).flatMap((group) => group.nodeIds));
    const selectable = collapsed.size ? (id: string) => !collapsed.has(id) : () => true;
    const ids = additive ? Array.from(new Set([...base.filter(selectable), ...hit.filter(selectable)])) : hit.filter(selectable);
    setup.setSelectedNodeIds(new Set(ids as Parameters<typeof setup.setSelectedNodeIds>[0] extends Set<infer T> ? T[] : never));
    setup.setSelectedNodeId((ids.length ? ids[ids.length - 1] : null) as Parameters<typeof setup.setSelectedNodeId>[0]);
    // 多选时单节点 composer / 面板让位：二者都绑定单个节点，留着会压住多选对齐条。
    if (ids.length > 1) { setup.setComposerNodeId(null); setup.setPanelNodeId(null); }
  }, [setup.setSelectedNodeIds, setup.setSelectedNodeId, setup.setComposerNodeId, setup.setPanelNodeId, workflow.groups]);
  useCanvasGestures({ workflow, setWorkflow: setup.setWorkflowSynced, dragDraft, setDragDraft, multiDragDraft: setup.multiDragDraft, setMultiDragDraft: setup.setMultiDragDraft, marqueeDraft: setup.marqueeDraft, setMarqueeDraft: setup.setMarqueeDraft, onMarqueeHit, resizeDraft, setResizeDraft, panDraft, setPanDraft, canvasZoomRef, canvasPanRef, canvasViewportRef, gridSnapRef, panMovedRef, setCanvasPanPosition, applyPanFrame: setup.panFrame, pushCanvasSnapshot: setup.pushCanvasSnapshot, suppressCanvasClickRef: setup.suppressCanvasClickRef, suppressNodeClickRef: setup.suppressNodeClickRef });

  useEffect(() => {
    const initialZoom = window.matchMedia("(max-width: 767px)").matches ? 1 : CANVAS_DESKTOP_FIT_ZOOM;
    canvasZoomRef.current = initialZoom;
    setCanvasZoom(initialZoom);
    setCanvasPanPosition(DEFAULT_CANVAS_PAN);
    const frame = window.requestAnimationFrame(() => { if (persistence.workflowLoadedRef.current) fitCanvas(persistence.workflowRef.current); });
    return () => window.cancelAnimationFrame(frame);
  }, [seedWorkflow]);

  return { persistenceState: persistence.persistenceState, resolveWorkspaceConflict: persistence.resolveWorkspaceConflict, assetLibrary, shotQueue, ...directorActions, ...nodeActions };
}

export type CanvasWorkspaceRuntime = ReturnType<typeof useCanvasWorkspaceRuntime>;

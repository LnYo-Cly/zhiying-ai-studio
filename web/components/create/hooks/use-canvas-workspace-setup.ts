import { useMemo, useRef } from "react";
import { createEmptyWorkflow, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { formatLaunchAgentNote, formatLaunchBanner, type CanvasLaunchParams } from "@/lib/zhiying/launch-params";
import { buildImageAssetWorkflow, IMAGE_ASSET_PRESETS } from "@/lib/zhiying/image-asset-draft";
import { createDefaultWorldbook } from "@/lib/zhiying/worldbook-model";
import { useCanvasConnections } from "./use-canvas-connections";
import { useCanvasHistory } from "./use-canvas-history";
import { useCanvasInteractions } from "./use-canvas-interactions";
import { useCanvasNavigation } from "./use-canvas-navigation";
import { useCanvasViewport } from "./use-canvas-viewport";
import { useCanvasWorkspaceState } from "./use-canvas-workspace-state";
import { useCollabSync } from "./use-collab-sync";
import { getNodeTitle } from "../canvas/director-desk-utils";
import { canvasProjectTitle } from "../canvas/canvas-types";

export function useCanvasWorkspaceSetup(launch: CanvasLaunchParams) {
  const launchBanner = useMemo(() => formatLaunchBanner(launch), [launch.prompt, launch.model, launch.ratio, launch.duration, launch.hasPrompt]);
  // 官方示例流程（AI 图片素材）铺图片模板；普通提示词不再自动铺开场稿——
  // 固定 7 节点模板已下线：prompt 只进标题与 Agent，不再进画布种子。
  const imageAssetPreset = useMemo(() => {
    const flow = launch.flow;
    if (!flow || !flow.startsWith("image-assets:")) return null;
    return IMAGE_ASSET_PRESETS.find((preset) => preset.id === flow.slice("image-assets:".length)) ?? null;
  }, [launch.flow]);
  const launchAgentNote = useMemo(() => formatLaunchAgentNote(launch), [launch.prompt, launch.model, launch.ratio, launch.duration, launch.hasPrompt]);
  const seedWorkflow = useMemo(() => {
    // 内存夹具模式（/canvas-perf）：文档直进种子，不走 localStorage 往返。
    if (launch.localFixture) return launch.localFixture;
    if (imageAssetPreset) return buildImageAssetWorkflow(imageAssetPreset, launch.projectId ?? undefined);
    const empty = createEmptyWorkflow();
    // 空白种子也带上 prompt 派生标题（与建项目时用的同一函数）：画布顶栏读 workflow.title，
    // 不盖的话 prompt 启动会从"一句话标题"退化成"未命名工作区"。无 prompt 时与 empty.title 相同。
    const title = canvasProjectTitle(launch.prompt);
    return launch.projectId ? { ...empty, projectId: launch.projectId, title } : { ...empty, title };
  }, [launch.localFixture, imageAssetPreset, launch.projectId, launch.prompt]);
  const seedWorldbook = useMemo(() => createDefaultWorldbook(seedWorkflow.projectId), [seedWorkflow.projectId]);
  const imageFlowBanner = imageAssetPreset
    ? `已展开「AI 图片素材 · ${imageAssetPreset.title}」流程：每个图片节点都带提示词，选中即可生成。`
    : "";
  const state = useCanvasWorkspaceState(seedWorkflow, seedWorldbook, imageFlowBanner || launchBanner || "");
  // 协作 P1-3：先于其余 hook 声明——connections 等要接 setWorkflowSynced（diff 桥）
  // 夹具模式无协作房间：projectId 传空让 useCollabSync 早退，不连 WS。
  const collab = useCollabSync({ projectId: launch.localFixture ? "" : state.workflow.projectId, workflow: state.workflow, worldbook: state.worldbook, setWorkflow: state.setWorkflow, setWorldbook: state.setWorldbook });
  const suppressCanvasClickRef = useRef(false);
  const suppressNodeClickRef = useRef(false);
  /** 参考拾取目标：stage 在拾取开关时写入，拖拽起手据此让路（见 useCanvasInteractions）。 */
  const referencePickNodeIdRef = useRef<WorkflowNodeId | null>(null);
  // 工作区写纪律：所有「文档变更」一律走 collab 的 synced setter（diff→ops 广播）；
  // 裸 state.setWorkflow 只留给远端应用侧（collab 内部 / 持久化远端加载），否则
  // collab 激活时 PUT 被旁路、ops 又不发，写入会静默丢远端（撤销/整理/文本编辑同属）。
  const history = useCanvasHistory({ workflow: state.workflow, worldbook: state.worldbook, setWorkflow: collab.setWorkflowSynced, setWorldbook: collab.setWorldbookSynced, setBanner: state.setBanner, setBannerAction: state.setBannerAction });
  const viewport = useCanvasViewport({ workflow: state.workflow, gridSnap: state.gridSnap, setWorkflow: collab.setWorkflowSynced, onPushSnapshot: history.pushCanvasSnapshot });
  const navigation = useCanvasNavigation({ canvasViewportRef: viewport.canvasViewportRef, canvasZoomRef: viewport.canvasZoomRef, canvasPanRef: viewport.canvasPanRef, setCanvasPanPosition: viewport.setCanvasPanPosition });
  const connections = useCanvasConnections({ workflow: state.workflow, setWorkflow: collab.setWorkflowSynced, setSelectedNodeId: state.setSelectedNodeId, setSelectedEdgeId: state.setSelectedEdgeId, setMenuOpen: state.setMenuOpen, setComposerNodeId: state.setComposerNodeId, pushCanvasSnapshot: history.pushCanvasSnapshot, setBanner: state.setBanner, getNodeTitle, toCanvasPoint: navigation.toCanvasPoint, scrollNodesIntoView: navigation.scrollNodesIntoView, readOnly: launch.readOnly });
  const interactions = useCanvasInteractions({ workflow: state.workflow, setSelectedNodeId: state.setSelectedNodeId, setSelectedEdgeId: state.setSelectedEdgeId, setMenuOpen: state.setMenuOpen, setConnectionDraft: connections.setConnectionDraft, setDragDraft: state.setDragDraft, setResizeDraft: state.setResizeDraft, setPanDraft: state.setPanDraft, canvasViewportRef: viewport.canvasViewportRef, canvasPanRef: viewport.canvasPanRef, moveToolActive: state.moveToolActive, selectedNodeIds: state.selectedNodeIds, setSelectedNodeIds: state.setSelectedNodeIds, setMultiDragDraft: state.setMultiDragDraft, setMarqueeDraft: state.setMarqueeDraft, suppressCanvasClickRef, suppressNodeClickRef, spacePressedRef: viewport.spacePressedRef, panMovedRef: viewport.panMovedRef, cancelCanvasAnimation: viewport.cancelCanvasAnimation, readOnly: launch.readOnly, referencePickNodeIdRef });
  const { startNodeDrag, startGroupDrag, startNodeResize, startCanvasPan, startMarquee } = interactions;
  return { launch, launchBanner, launchAgentNote, seedWorkflow, seedWorldbook, suppressCanvasClickRef, suppressNodeClickRef, referencePickNodeIdRef, ...state, ...history, ...viewport, ...navigation, ...connections, ...collab, startNodeDrag, startGroupDrag, startNodeResize, startCanvasPan, startMarquee };
}

export type CanvasWorkspaceSetup = ReturnType<typeof useCanvasWorkspaceSetup>;

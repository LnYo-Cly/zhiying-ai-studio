"use client";

import dynamic from "next/dynamic";
import type { WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { deriveEpisodePlan } from "@/lib/zhiying/opening-plan-prompt";
import { findNodeIdByAssetIds } from "@/lib/zhiying/studio-agent/batch-locate";
import type { GenerationBatchItemView } from "@/lib/zhiying/studio-agent/types";

// Agent 面板链（agent-panel  消息渲染/工具卡片）是画布上最重的按需面板：动态
// 边界让面板链不进 /canvas 首编译图，面板首次挂载时才加载。
const CanvasAgentPanel = dynamic(
  () => import("./canvas-agent-panel").then((module) => module.CanvasAgentPanel),
  { ssr: false },
);

/**
 * Agent 面板 slot：CanvasAgentPanel 的 prop 装配从 canvas-workspace-view 拆出（控规模）。
 * props 由调用方整包展开（workspace view 的 props bag），这里只取面板所需字段。
 */
export function AgentPanelSlot(props: Record<string, any> & { selectedNodeId: WorkflowNodeId | null; agentTargetTitle: string | null }) {
  const {
    pendingAskUser, pendingAsync, agentBusy, liveRun, handleAskUserAnswer, agentMessages, agentPreview, agentSnapshots,
    agentTargetTitle, agentFocusToken, agentPrefill, agentMentionItems, agentPresetMentions,
    attachableNode, studioSessionId, agentSessions,
    setAgentOpen, setMobileAgentOpen, setFollowNodeId, handleAgentSubmit, applyAgentPreview, rejectAgentPreview, submitBatchApproval, batchHint, approveOpsForSession, permissionMode, setPermissionMode, disableAutoApprove,
    handleNewSession, undoAgentOperation, restoreAgentMessage, handleSelectSession, handleArchiveSession, handleRestoreSession,
    handleRenameSession, handleUseSkill, handleSelectSkill, handleRemoveSkill, sessionSkills, modelCatalog, currentModel,
    handleSwitchModel, handleRetryLast, handleCancelRun, selectedNodeId, workflow, queuedMessages, queuePaused, removeQueuedMessage, resumeQueue,
    locateNode, workspaceView, setWorkspaceView,
  } = props;
  const nodes = (workflow?.nodes ?? []) as WorkflowNode[];
  const canvasNodeIds = new Set(nodes.map((node) => node.id));
  // 「在画布定位」：先在画布外（剧本/时间线）就先切回工作流视图，再平移选中节点。
  const onLocateNode = locateNode
    ? (nodeId: string) => {
      if (workspaceView && workspaceView !== "workflow") setWorkspaceView?.("workflow");
      locateNode(nodeId);
    }
    : undefined;
  const resolveItemNodeId = (item: GenerationBatchItemView) => findNodeIdByAssetIds(nodes, item.task?.assetIds ?? []);
  return (
    <CanvasAgentPanel {...{
      pendingAskUser, pendingAsync, agentBusy, liveRun, handleAskUserAnswer, agentMessages, agentPreview, agentSnapshots,
      agentTargetTitle, agentFocusToken, agentPrefill, agentMentionItems, agentPresetMentions,
      attachableNode: attachableNode ?? (selectedNodeId && agentTargetTitle ? { id: selectedNodeId, label: agentTargetTitle } : null),
      selectedSessionId: studioSessionId,
      sessionTitle: agentSessions.find((s: { id: string; title: string }) => s.id === studioSessionId)?.title ?? null,
      // 桌面收起右缘坞，窄屏同时收起移动 Sheet（两套开态都要关，否则面板看起来没收起）。
      onClose: () => { setAgentOpen(false); setMobileAgentOpen?.(false); },
      onExitFollow: () => setFollowNodeId(null), handleAgentSubmit, applyAgentPreview, rejectAgentPreview, submitBatchApproval, batchHint, approveOpsForSession, permissionMode, setPermissionMode, disableAutoApprove,
      newAgentSession: handleNewSession, undoAgentOperation, restoreAgentMessage, agentSessions,
      handleSelectSession, handleArchiveSession, handleRestoreSession, handleRenameSession, handleUseSkill, handleSelectSkill, handleRemoveSkill, sessionSkills, modelCatalog, currentModel, handleSwitchModel, handleRetryLast, handleCancelRun, projectId: workflow?.projectId, queuedMessages, queuePaused, removeQueuedMessage, resumeQueue,
      onLocateNode, canvasNodeIds, resolveItemNodeId,
      episodePlan: deriveEpisodePlan(workflow?.nodes ?? []),
    }} />
  );
}

"use client";

import { AgentPanel, type AgentMentionItem } from "@/components/agent/agent-panel";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AgentPendingAsync, AskUserAnswerInput, AskUserPending } from "@/lib/zhiying/studio-agent/client";
import type { AgentLiveRun, AgentPanelPrefill, AgentQueuedMessage, AgentSessionItem } from "@/components/agent/agent-panel-types";
import type { AgentPermissionMode, AgentSendAttachment, BatchApprovalDecisionBody, GenerationBatchItemView, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { AgentBatchHint } from "@/lib/zhiying/studio-agent/run-stream-reducer";
import type { EpisodePlanStep } from "@/lib/zhiying/opening-plan-prompt";
import { EpisodePlanStrip } from "./episode-plan-strip";

type CanvasAgentPanelProps = {
  pendingAskUser: AskUserPending | null;
  pendingAsync?: AgentPendingAsync | null;
  agentBusy: boolean;
  liveRun: AgentLiveRun | null;
  handleAskUserAnswer: (answers: AskUserAnswerInput[]) => void;
  agentMessages: AgentMessage[];
  agentPreview: AgentOperationPreview | null;
  agentSnapshots: unknown[];
  agentTargetTitle: string | null;
  agentFocusToken: number;
  agentPrefill?: AgentPanelPrefill | null;
  agentMentionItems: AgentMentionItem[];
  agentPresetMentions?: AgentMentionItem[];
  attachableNode?: { id: string; label: string } | null;
  selectedSessionId?: string | null;
  sessionTitle?: string | null;
  onClose?: () => void;
  onExitFollow?: () => void;
  handleAgentSubmit: (text: string, attachments?: AgentSendAttachment[]) => void;
  handleUseSkill?: (skillId: string, name: string) => void;
  /** 技能库/斜杠选择：只绑定会话 chips（先选后发）。 */
  handleSelectSkill?: (skillId: string, name: string) => void;
  handleRemoveSkill?: (skillId: string) => void;
  sessionSkills?: Array<{ id: string; name: string }>;
  handleRetryLast?: () => void;
  handleCancelRun?: () => void;
  applyAgentPreview: () => void;
  /** 拒绝审批：把 reject 决策投递进 durable wait（不是本地丢卡）；可选备注随决议回传模型。 */
  rejectAgentPreview: (note?: string) => void;
  /** Y7-PR3 批量审批决议投递（含服务端 quoteId 与逐项编辑）。 */
  submitBatchApproval?: (body: BatchApprovalDecisionBody) => Promise<void>;
  /** Y7-PR3 批生命周期 SSE 提示（看板轮询启停）。 */
  batchHint?: AgentBatchHint | null;
  approveOpsForSession?: () => void;
  /** 会话级权限模式（只读 / 请求审批 / 自动执行）。 */
  permissionMode?: AgentPermissionMode;
  /** 盾菜单切换会话级权限模式。 */
  setPermissionMode?: (mode: AgentPermissionMode) => void;
  disableAutoApprove?: () => void;
  newAgentSession: () => void;
  undoAgentOperation: () => void;
  /** W2c 消息级回滚：把画布恢复到该消息操作应用后的时刻。 */
  restoreAgentMessage?: (message: AgentMessage) => void;
  agentSessions: AgentSessionItem[];
  handleSelectSession: (sessionId: string) => void;
  handleArchiveSession?: (sessionId: string) => void;
  handleRestoreSession?: (sessionId: string) => void;
  handleRenameSession?: (title: string) => void;
  modelCatalog: ModelCatalogItem[];
  currentModel: string;
  handleSwitchModel: (modelId: string) => void;
  /** 画布项目 id：贴图上传为项目资产的挂载点。 */
  projectId?: string | null;
  /** 宿主派生的本集阶段进度（null 时隐藏输入框上一行）。 */
  episodePlan?: EpisodePlanStep[] | null;
  queuedMessages?: AgentQueuedMessage[];
  queuePaused?: boolean;
  removeQueuedMessage?: (id: string) => void;
  resumeQueue?: () => void;
  /** 「在画布定位」：切回工作流视图 + 平移选中（批看板与工具卡共用）。 */
  onLocateNode?: (nodeId: string) => void;
  canvasNodeIds?: ReadonlySet<string>;
  resolveItemNodeId?: (item: GenerationBatchItemView) => string | null;
};

export function CanvasAgentPanel({
  pendingAskUser, pendingAsync, agentBusy, liveRun, handleAskUserAnswer, agentMessages, agentPreview, agentSnapshots,
  agentTargetTitle, agentFocusToken, agentPrefill, agentMentionItems, agentPresetMentions, attachableNode, selectedSessionId, sessionTitle, onClose, onExitFollow, handleAgentSubmit, handleUseSkill, handleSelectSkill, handleRemoveSkill, sessionSkills, handleRetryLast, handleCancelRun, applyAgentPreview, rejectAgentPreview, submitBatchApproval, batchHint,
  newAgentSession, undoAgentOperation, restoreAgentMessage, agentSessions,
  handleSelectSession, handleArchiveSession, handleRestoreSession, handleRenameSession, modelCatalog, currentModel, handleSwitchModel, approveOpsForSession, permissionMode, setPermissionMode, disableAutoApprove, projectId, episodePlan, queuedMessages, queuePaused, removeQueuedMessage, resumeQueue, onLocateNode, canvasNodeIds, resolveItemNodeId,
}: CanvasAgentPanelProps) {
  return (
    <div className="flex size-full min-h-0 flex-col">
      <div className="min-h-0 flex-1"><AgentPanel
        messages={agentMessages} liveRun={liveRun} preview={agentPreview} canUndo={agentSnapshots.length > 0}
        pendingAskUser={pendingAskUser} pendingAsync={pendingAsync} onAskUserAnswer={handleAskUserAnswer} busy={agentBusy}
        contextTitle={agentTargetTitle || (agentBusy ? "思考中…" : null)} focusToken={agentFocusToken} prefill={agentPrefill}
        mentionItems={agentMentionItems} presetMentions={agentPresetMentions} attachableNode={attachableNode ?? null} selectedSessionId={selectedSessionId ?? null} sessionTitle={sessionTitle} onRenameSession={handleRenameSession} onClose={onClose} onInputEscape={onExitFollow} onSubmit={handleAgentSubmit} onUseSkill={handleUseSkill} onSelectSkill={handleSelectSkill} sessionSkills={sessionSkills} onRemoveSkill={handleRemoveSkill} onApply={applyAgentPreview}
        onCancel={rejectAgentPreview}
        onSubmitBatch={submitBatchApproval} batchHint={batchHint}
        onApproveSession={approveOpsForSession} permissionMode={permissionMode} onPermissionModeChange={setPermissionMode} onDisableAutoApprove={disableAutoApprove}
        onNewSession={newAgentSession} onUndo={undoAgentOperation} onRestoreMessage={restoreAgentMessage} sessions={agentSessions}
        onSelectSession={handleSelectSession}
        onArchiveSession={handleArchiveSession} onRestoreSession={handleRestoreSession}
        models={modelCatalog} currentModel={currentModel} onSwitchModel={handleSwitchModel} onRetryLast={handleRetryLast} onCancelRun={handleCancelRun} projectId={projectId}
        queuedMessages={queuedMessages} queuePaused={queuePaused} onRemoveQueued={removeQueuedMessage} onResumeQueue={resumeQueue}
        onLocateNode={onLocateNode} canvasNodeIds={canvasNodeIds} resolveItemNodeId={resolveItemNodeId}
        planStrip={episodePlan ? <EpisodePlanStrip steps={episodePlan} /> : null}
      /></div>
    </div>
  );
}

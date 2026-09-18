"use client";

import { AgentPanel, type AgentMentionItem } from "@/components/agent/agent-panel";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AskUserAnswerInput, AskUserPending } from "@/lib/zhiying/studio-agent/client";
import type { AgentLiveRun, AgentPanelPrefill, AgentSessionItem } from "@/components/agent/agent-panel-types";
import type { AgentSendAttachment, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";

type CanvasAgentPanelProps = {
  pendingAskUser: AskUserPending | null;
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
  handleRemoveSkill?: (skillId: string) => void;
  sessionSkills?: Array<{ id: string; name: string }>;
  handleRetryLast?: () => void;
  handleCancelRun?: () => void;
  applyAgentPreview: () => void;
  approveOpsForSession?: () => void;
  opsAutoApprove?: boolean;
  disableOpsAutoApprove?: () => void;
  setAgentPreview: (preview: AgentOperationPreview | null) => void;
  setBanner: (value: string) => void;
  newAgentSession: () => void;
  undoAgentOperation: () => void;
  agentSessions: AgentSessionItem[];
  handleSelectSession: (sessionId: string) => void;
  handleArchiveSession?: (sessionId: string) => void;
  handleRestoreSession?: (sessionId: string) => void;
  handleRenameSession?: (title: string) => void;
  modelCatalog: ModelCatalogItem[];
  currentModel: string;
  handleSwitchModel: (modelId: string) => void;
};

export function CanvasAgentPanel({
  pendingAskUser, agentBusy, liveRun, handleAskUserAnswer, agentMessages, agentPreview, agentSnapshots,
  agentTargetTitle, agentFocusToken, agentPrefill, agentMentionItems, agentPresetMentions, attachableNode, selectedSessionId, sessionTitle, onClose, onExitFollow, handleAgentSubmit, handleUseSkill, handleRemoveSkill, sessionSkills, handleRetryLast, handleCancelRun, applyAgentPreview,
  setAgentPreview, setBanner, newAgentSession, undoAgentOperation, agentSessions,
  handleSelectSession, handleArchiveSession, handleRestoreSession, handleRenameSession, modelCatalog, currentModel, handleSwitchModel, approveOpsForSession, opsAutoApprove, disableOpsAutoApprove,
}: CanvasAgentPanelProps) {
  return (
    <div className="flex size-full min-h-0 flex-col">
      <div className="min-h-0 flex-1"><AgentPanel
        messages={agentMessages} liveRun={liveRun} preview={agentPreview} canUndo={agentSnapshots.length > 0}
        pendingAskUser={pendingAskUser} onAskUserAnswer={handleAskUserAnswer} busy={agentBusy}
        contextTitle={agentTargetTitle || (agentBusy ? "思考中…" : null)} focusToken={agentFocusToken} prefill={agentPrefill}
        mentionItems={agentMentionItems} presetMentions={agentPresetMentions} attachableNode={attachableNode ?? null} selectedSessionId={selectedSessionId ?? null} sessionTitle={sessionTitle} onRenameSession={handleRenameSession} onClose={onClose} onInputEscape={onExitFollow} onSubmit={handleAgentSubmit} onUseSkill={handleUseSkill} sessionSkills={sessionSkills} onRemoveSkill={handleRemoveSkill} onApply={applyAgentPreview}
        onCancel={() => { setAgentPreview(null); setBanner("已拒绝 Agent 操作。"); }}
        onApproveSession={approveOpsForSession} opsAutoApprove={opsAutoApprove} onDisableAutoApprove={disableOpsAutoApprove}
        onNewSession={newAgentSession} onUndo={undoAgentOperation} sessions={agentSessions}
        onSelectSession={handleSelectSession}
        onArchiveSession={handleArchiveSession} onRestoreSession={handleRestoreSession}
        models={modelCatalog} currentModel={currentModel} onSwitchModel={handleSwitchModel} onRetryLast={handleRetryLast} onCancelRun={handleCancelRun}
      /></div>
    </div>
  );
}

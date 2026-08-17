"use client";

import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import { previewFromAssistantContent, messagesFromHistory } from "../hooks/use-agent-session";
import { AgentPanel, type AgentMentionItem } from "@/components/agent/agent-panel";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AskUserAnswerInput, AskUserPending } from "@/lib/zhiying/studio-agent/client";
import type { AgentLiveRun, AgentSessionItem } from "@/components/agent/agent-panel-types";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";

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
  agentMentionItems: AgentMentionItem[];
  agentPresetMentions?: AgentMentionItem[];
  attachableNode?: { id: string; label: string } | null;
  selectedSessionId?: string | null;
  onClose?: () => void;
  onExitFollow?: () => void;
  handleAgentSubmit: (text: string) => void;
  handleRetryLast?: () => void;
  handleCancelRun?: () => void;
  applyAgentPreview: () => void;
  setAgentPreview: (preview: AgentOperationPreview | null) => void;
  setBanner: (value: string) => void;
  newAgentSession: () => void;
  undoAgentOperation: () => void;
  agentSessions: AgentSessionItem[];
  setStudioSessionId: (sessionId: string) => void;
  setAgentMessages: (messages: AgentMessage[]) => void;
  modelCatalog: ModelCatalogItem[];
  currentModel: string;
  handleSwitchModel: (modelId: string) => void;
};

export function CanvasAgentPanel({
  pendingAskUser, agentBusy, liveRun, handleAskUserAnswer, agentMessages, agentPreview, agentSnapshots,
  agentTargetTitle, agentFocusToken, agentMentionItems, agentPresetMentions, attachableNode, selectedSessionId, onClose, onExitFollow, handleAgentSubmit, handleRetryLast, handleCancelRun, applyAgentPreview,
  setAgentPreview, setBanner, newAgentSession, undoAgentOperation, agentSessions,
  setStudioSessionId, setAgentMessages, modelCatalog, currentModel, handleSwitchModel,
}: CanvasAgentPanelProps) {
  return (
    <div className="dark flex size-full min-h-0 flex-col">
      <div className="min-h-0 flex-1"><AgentPanel
        messages={agentMessages} liveRun={liveRun} preview={agentPreview} canUndo={agentSnapshots.length > 0}
        pendingAskUser={pendingAskUser} onAskUserAnswer={handleAskUserAnswer}
        contextTitle={agentTargetTitle || (agentBusy ? "思考中…" : null)} focusToken={agentFocusToken}
        mentionItems={agentMentionItems} presetMentions={agentPresetMentions} attachableNode={attachableNode ?? null} selectedSessionId={selectedSessionId ?? null} onClose={onClose} onInputEscape={onExitFollow} onSubmit={handleAgentSubmit} onApply={applyAgentPreview}
        onCancel={() => { setAgentPreview(null); setBanner("已取消 Agent 操作预览。"); }}
        onNewSession={newAgentSession} onUndo={undoAgentOperation} sessions={agentSessions}
        onSelectSession={async (sid: string) => {
          setStudioSessionId(sid);
          const remote = await studioAgentApi.listMessages(sid);
          setAgentMessages(messagesFromHistory(remote));
          const last = [...remote].reverse().find((message) => message.role === "assistant");
          const content = (last?.content ?? {}) as Record<string, unknown>;
          setAgentPreview(previewFromAssistantContent(content, String(content.text || "")));
        }}
        models={modelCatalog} currentModel={currentModel} onSwitchModel={handleSwitchModel} onRetryLast={handleRetryLast} onCancelRun={handleCancelRun}
      /></div>
    </div>
  );
}

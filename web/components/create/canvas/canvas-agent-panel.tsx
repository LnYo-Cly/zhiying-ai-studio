"use client";

import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import { AgentPanel, type AgentMentionItem } from "@/components/agent/agent-panel";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AgentSessionItem } from "@/components/agent/agent-panel-types";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

type AskUserRequest = { question?: string; options?: Array<{ id: string; label: string }> } | undefined;

type CanvasAgentPanelProps = {
  pendingAskUser: { request?: AskUserRequest } | null;
  agentBusy: boolean;
  handleAskUserAnswer: (optionId?: string, text?: string) => void;
  agentMessages: AgentMessage[];
  agentPreview: AgentOperationPreview | null;
  agentSnapshots: unknown[];
  agentTargetTitle: string | null;
  agentFocusToken: number;
  agentMentionItems: AgentMentionItem[];
  agentPresetMentions?: AgentMentionItem[];
  onExitFollow?: () => void;
  handleAgentSubmit: (text: string) => void;
  applyAgentPreview: () => void;
  setAgentPreview: (preview: AgentOperationPreview | null) => void;
  setBanner: (value: string) => void;
  clearAgentConversation: () => void;
  undoAgentOperation: () => void;
  agentSessions: AgentSessionItem[];
  setStudioSessionId: (sessionId: string) => void;
  setAgentMessages: (messages: AgentMessage[]) => void;
  modelCatalog: ModelCatalogItem[];
  currentModel: string;
  handleSwitchModel: (modelId: string) => void;
};

export function CanvasAgentPanel({
  pendingAskUser, agentBusy, handleAskUserAnswer, agentMessages, agentPreview, agentSnapshots,
  agentTargetTitle, agentFocusToken, agentMentionItems, agentPresetMentions, onExitFollow, handleAgentSubmit, applyAgentPreview,
  setAgentPreview, setBanner, clearAgentConversation, undoAgentOperation, agentSessions,
  setStudioSessionId, setAgentMessages, modelCatalog, currentModel, handleSwitchModel,
}: CanvasAgentPanelProps) {
  return (
    <div className="dark flex size-full min-h-0 flex-col">
      {pendingAskUser ? <Alert className="shrink-0 gap-1.5 rounded-none border-x-0 border-t-0 px-3 py-2">
        <AlertTitle className="text-xs font-semibold">需要确认：{pendingAskUser.request?.question || "请选择"}</AlertTitle>
        <div className="flex flex-wrap gap-2">
          {(pendingAskUser.request?.options || []).map((opt) => <Button key={opt.id} type="button" size="sm" className="h-7 px-2 text-xs font-bold" disabled={agentBusy} onClick={() => handleAskUserAnswer(opt.id)}>{opt.label}</Button>)}
          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs font-bold" disabled={agentBusy} onClick={() => handleAskUserAnswer(undefined, "稍后再说")}>稍后再说</Button>
        </div>
      </Alert> : null}
      <div className="min-h-0 flex-1"><AgentPanel
        messages={agentMessages} preview={agentPreview} canUndo={agentSnapshots.length > 0}
        contextTitle={agentTargetTitle || (agentBusy ? "思考中…" : null)} focusToken={agentFocusToken}
        mentionItems={agentMentionItems} presetMentions={agentPresetMentions} onInputEscape={onExitFollow} onSubmit={handleAgentSubmit} onApply={applyAgentPreview}
        onCancel={() => { setAgentPreview(null); setBanner("已取消 Agent 操作预览。"); }}
        onClear={clearAgentConversation} onUndo={undoAgentOperation} sessions={agentSessions}
        onSelectSession={async (sid: string) => { setStudioSessionId(sid); const remote = await studioAgentApi.listMessages(sid); setAgentMessages(remote.map((message) => ({ id: message.id, role: message.role === "assistant" ? "assistant" : "user", text: String((message.content as { text?: string })?.text || "") }))); }}
        models={modelCatalog} currentModel={currentModel} onSwitchModel={handleSwitchModel}
      /></div>
    </div>
  );
}

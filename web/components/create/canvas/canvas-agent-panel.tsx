"use client";

import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import { AgentPanel } from "@/components/agent/agent-panel";

export function CanvasAgentPanel(props: Record<string, any>) {
  const {
    pendingAskUser, agentBusy, handleAskUserAnswer, agentMessages, agentPreview, agentSnapshots,
    agentTargetTitle, agentFocusToken, agentMentionItems, handleAgentSubmit, applyAgentPreview,
    setAgentPreview, setBanner, clearAgentConversation, undoAgentOperation, agentSessions,
    setStudioSessionId, setAgentMessages, modelCatalog, currentModel, handleSwitchModel,
  } = props;
  return (
    <div className="flex size-full min-h-0 flex-col">
      {pendingAskUser ? <div className="shrink-0 border-b border-[#2a2c30] bg-[#1d2024] px-3 py-2 text-xs text-[#f1f1f2]">
        <div className="mb-2 font-semibold">需要确认：{pendingAskUser.request?.question || "请选择"}</div>
        <div className="flex flex-wrap gap-2">
          {(pendingAskUser.request?.options || []).map((opt: { id: string; label: string }) => <button key={opt.id} type="button" disabled={agentBusy} className="rounded-md bg-[#e9e9ea] px-2 py-1 font-bold text-[#18191b] disabled:opacity-50" onClick={() => handleAskUserAnswer(opt.id)}>{opt.label}</button>)}
          <button type="button" disabled={agentBusy} className="rounded-md border border-[#3a3d44] px-2 py-1 text-[#c7cad1] disabled:opacity-50" onClick={() => handleAskUserAnswer(undefined, "稍后再说")}>稍后再说</button>
        </div>
      </div> : null}
      <div className="min-h-0 flex-1"><AgentPanel
        messages={agentMessages} preview={agentPreview} canUndo={agentSnapshots.length > 0}
        contextTitle={agentTargetTitle || (agentBusy ? "思考中…" : null)} focusToken={agentFocusToken}
        mentionItems={agentMentionItems} onSubmit={handleAgentSubmit} onApply={applyAgentPreview}
        onCancel={() => { setAgentPreview(null); setBanner("已取消 Agent 操作预览。"); }}
        onClear={clearAgentConversation} onUndo={undoAgentOperation} sessions={agentSessions}
        onSelectSession={async (sid: string) => { setStudioSessionId(sid); const remote = await studioAgentApi.listMessages(sid); setAgentMessages(remote.map((message) => ({ id: message.id, role: message.role === "assistant" ? "assistant" : "user", text: String((message.content as { text?: string })?.text || "") }))); }}
        models={modelCatalog} currentModel={currentModel} onSwitchModel={handleSwitchModel}
      /></div>
    </div>
  );
}

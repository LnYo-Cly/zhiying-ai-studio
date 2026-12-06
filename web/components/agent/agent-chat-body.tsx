"use client";

// 聊天主体：AI Elements conversation/message 渲染消息栈 + parts，
// ask_user 问卷走 shadcn Questionnaire（多题、单选 + 自由回答），空态走 suggestion。

import { useEffect, useRef, type FormEvent } from "react";
import { AlertCircle, Clapperboard, History, RotateCw } from "lucide-react";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { BatchApprovalDecisionBody } from "@/lib/zhiying/studio-agent/types";
import type { AgentPendingAsync, AskUserAnswerInput, AskUserOption, AskUserPending } from "@/lib/zhiying/studio-agent/client";
import { dispatchAgentToScript } from "@/components/create/hooks/canvas-agent-to-script";
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
import { Questionnaire, QuestionnaireActions, QuestionnaireChoice, QuestionnaireChoices, QuestionnaireDescription, QuestionnaireError, QuestionnaireInput, QuestionnaireItem, QuestionnaireNext, QuestionnairePrevious, QuestionnaireProgress, QuestionnaireSubmit, QuestionnaireTitle } from "@/components/ui/questionnaire";
import { AgentMessageParts } from "./agent-message-parts";
import { AgentMessageUsage } from "./agent-message-usage";
import { AgentPreviewTask } from "./agent-preview-task";
import { type AgentLiveRun } from "./agent-panel-types";
import { AgentSkillCards } from "./agent-skill-cards";
import { AgentScriptEntries } from "./agent-script-entries";

export function AgentChatBody({ messages, liveRun, preview, pendingAskUser, pendingAsync, onAskUserAnswer, onSubmit, onUseSkill, onApply, onCancel, onApproveSession, onRetryLast, onCancelRun, onRestoreMessage, sessionId, onSubmitBatch, canvasNodeIds, onLocateNode }: {
  messages: AgentMessage[]; liveRun?: AgentLiveRun | null; preview: AgentOperationPreview | null; pendingAskUser?: AskUserPending | null; pendingAsync?: AgentPendingAsync | null; onAskUserAnswer?: (answers: AskUserAnswerInput[]) => void; onSubmit: (text: string) => void; onUseSkill?: (skillId: string, name: string) => void; onApply: () => void; onCancel: (note?: string) => void; onApproveSession?: () => void; onRetryLast?: () => void; onCancelRun?: () => void; onRestoreMessage?: (message: AgentMessage) => void; sessionId?: string | null; onSubmitBatch?: (body: BatchApprovalDecisionBody) => Promise<void>; canvasNodeIds?: ReadonlySet<string>; onLocateNode?: (nodeId: string) => void;
}) {
  return <Conversation className="min-h-0 flex-1"><ConversationContent className="gap-3 px-4 py-3">
    {messages.length === 0 && !liveRun ? <EmptyState onSubmit={onSubmit} onUseSkill={onUseSkill} /> : null}
    {messages.map((message, index) => {
      const isLast = index === messages.length - 1;
      return <MessageRow key={message.id} message={message} canvasNodeIds={canvasNodeIds} onLocateNode={onLocateNode} onRetry={isLast && message.error ? onRetryLast : undefined} onRestore={message.snapshot && onRestoreMessage ? () => onRestoreMessage(message) : undefined} />;
    })}
    {liveRun ? <LiveRunRow liveRun={liveRun} canvasNodeIds={canvasNodeIds} onLocateNode={onLocateNode} onCancelRun={onCancelRun} /> : null}
    {preview ? <AgentPreviewTask preview={preview} onApply={onApply} onCancel={onCancel} onApproveSession={onApproveSession} sessionId={sessionId} onSubmitBatch={onSubmitBatch} /> : null}
    {pendingAskUser ? <AskUserQuestionnaire askUser={pendingAskUser} onAnswer={onAskUserAnswer} /> : null}
    {pendingAsync ? <PendingAsyncCard pending={pendingAsync} onCancelRun={onCancelRun} /> : null}
  </ConversationContent><ConversationScrollButton /></Conversation>;
}

/** H4：durable ASYNC wait 的「生成中」卡——任务在服务端跑，poller 唤醒后自动续跑。 */
function PendingAsyncCard({ pending, onCancelRun }: { pending: AgentPendingAsync; onCancelRun?: () => void }) {
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => { cardRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, []);
  const shortTaskId = pending.taskId && pending.taskId.length > 8 ? `…${pending.taskId.slice(-8)}` : pending.taskId;
  return (
    <div ref={cardRef} className="w-full"><Message from="assistant"><MessageContent className="w-full">
      <div className="rounded-xl border border-line-strong bg-surface-input p-3" role="status">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span className="size-1.5 animate-pulse rounded-full bg-ink-soft" />
          生成任务进行中{shortTaskId ? `（${shortTaskId}）` : ""}
        </div>
        <p className="mt-1 text-[11px] leading-4 text-ink-muted">Agent 已挂起等待生成结果，完成后自动继续，无需停留在本页。</p>
        {onCancelRun ? (
          <Button type="button" size="sm" variant="outline" className="mt-2 h-7 gap-1.5 text-[11px]" onClick={onCancelRun}>
            停止等待
          </Button>
        ) : null}
      </div>
    </MessageContent></Message></div>
  );
}

function EmptyState({ onSubmit, onUseSkill }: { onSubmit: (text: string) => void; onUseSkill?: (skillId: string, name: string) => void }) {
  // 空态单标题：主标题 + 副句收在一处；Skill 卡区不再自带标题（此前
  // 「我能帮你做什么？」「新的一天，新的 Skill」双标题垂直堆叠，视觉挤）。
  return <Empty className="py-10"><EmptyHeader><EmptyTitle className="text-base">我能帮你做什么？</EmptyTitle></EmptyHeader><EmptyContent className="max-w-md items-center gap-5">
    <p className="-mt-2 text-xs leading-5 text-ink-muted">描述你的创意，Agent 会帮你落到画布；或直接用一个 Skill 开始。</p>
    <AgentScriptEntries onSubmit={onSubmit} />
    <AgentSkillCards onUse={(skill) => {
      if (onUseSkill && skill.id) onUseSkill(skill.id, skill.name);
      else onSubmit(`使用技能「${skill.name}」帮我开始创作`);
    }} />
  </EmptyContent></Empty>;
}

function MessageRow({ message, canvasNodeIds, onLocateNode, onRetry, onRestore }: { message: AgentMessage; canvasNodeIds?: ReadonlySet<string>; onLocateNode?: (nodeId: string) => void; onRetry?: () => void; onRestore?: () => void }) {
  const isUser = message.role === "user";
  // 剧本/梗概落画布：assistant 文本 >20 字即给按钮（宽松判定），点击建 script 节点预填。
  const scriptText = !isUser ? assistantPlainText(message) : "";
  return <Message from={isUser ? "user" : "assistant"}><MessageContent>
    {message.parts?.length ? <AgentMessageParts parts={message.parts} canvasNodeIds={canvasNodeIds} onLocateNode={onLocateNode} /> : message.text ? <div className="whitespace-pre-wrap text-xs leading-5">{message.text}</div> : null}
    {message.error ? <AgentErrorCard error={message.error} onRetry={onRetry} /> : null}
    {message.warning ? <Badge variant="outline" className="mt-1.5 text-[10px] text-accent-warning" role="status">{message.warning}</Badge> : null}
    {!isUser ? (
      <AgentMessageUsage
        tokenInput={message.tokenInput}
        tokenOutput={message.tokenOutput}
        cacheReadTokens={message.cacheReadTokens}
        cacheCreationTokens={message.cacheCreationTokens}
        creditsCharged={message.creditsCharged}
      />
    ) : null}
    {scriptText.length > 20 ? (
      <Button type="button" size="sm" variant="outline" className="mt-2 h-7 gap-1.5 text-[11px]" data-agent-to-script onClick={() => dispatchAgentToScript(scriptText)}>
        <Clapperboard className="size-3" />
        创建分镜脚本
      </Button>
    ) : null}
    {onRestore ? (
      <Button type="button" size="sm" variant="outline" className="mt-2 h-7 gap-1.5 text-[11px]" title="把画布恢复到该条消息时刻（可撤销）" onClick={onRestore}>
        <History className="size-3" />
        恢复到此刻画布
      </Button>
    ) : null}
  </MessageContent></Message>;
}

function assistantPlainText(message: AgentMessage): string {
  if (message.parts?.length) return message.parts.filter((part) => part.type === "text").map((part) => part.text).join("\n").trim();
  return message.text.trim();
}

function AgentErrorCard({ error, onRetry }: { error: { code: string; message: string }; onRetry?: () => void }) {
  const title = humanizeAgentError(error);
  return (
    <div role="alert" className="mt-2 rounded-lg border border-destructive/30 bg-destructive/10 p-2.5">
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-destructive">{title}</p>
          {error.message && error.message !== title ? (
            <details className="mt-1">
              <summary className="cursor-pointer text-[11px] text-muted-foreground">技术详情</summary>
              <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] text-muted-foreground">{error.code ? `[${error.code}] ` : ""}{error.message}</pre>
            </details>
          ) : error.code ? (
            <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">{error.code}</p>
          ) : null}
          {onRetry ? (
            <Button type="button" size="sm" variant="outline" className="mt-2 h-7 gap-1.5 text-[11px]" onClick={onRetry}>
              <RotateCw className="size-3" />
              重试
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function humanizeAgentError(error: { code: string; message: string }): string {
  const code = (error.code || "").toLowerCase();
  if (code.includes("timeout") || /timeout|超时/i.test(error.message)) return "响应超时，请重试。";
  if (code.includes("unavailable") || code.includes("network") || /network|fetch|econn|不可用/i.test(error.message)) return "创作 Agent 暂时不可用，请稍后重试。";
  if (code.includes("unauthorized") || code.includes("auth") || /登录|鉴权|401/i.test(error.message)) return "登录态失效，请重新登录后再试。";
  if (code.includes("credit") || /积分|余额不足/i.test(error.message)) return "积分不足，请充值后再试。";
  if (error.message && !/^agent/i.test(error.message) && error.message.length <= 80) return error.message;
  return "Agent 执行失败，请重试。";
}

function LiveRunRow({ liveRun, canvasNodeIds, onLocateNode, onCancelRun }: { liveRun: AgentLiveRun; canvasNodeIds?: ReadonlySet<string>; onLocateNode?: (nodeId: string) => void; onCancelRun?: () => void }) {
  const { state, reconnectingAttempt = 0 } = liveRun;
  const reconnecting = reconnectingAttempt > 0;
  const cancelBtn = onCancelRun && (state.phase === "streaming" || reconnecting) ? (
    <Button type="button" size="sm" variant="outline" className="mt-2 h-7 gap-1.5 text-[11px]" onClick={onCancelRun}>
      停止生成
    </Button>
  ) : null;
  if (!state.parts.length && (state.phase === "streaming" || reconnecting)) {
    return <Message from="assistant"><MessageContent>
      <span role="status" className={`animate-pulse text-xs ${reconnecting ? "text-accent-warning" : "text-muted-foreground"}`}>
        {reconnecting ? (reconnectingAttempt === 1 ? "连接中断，正在重连…" : `连接中断，第 ${reconnectingAttempt} 次重连…`) : "思考中…"}
      </span>
      {cancelBtn}
    </MessageContent></Message>;
  }
  if (!state.parts.length) return null;
  return <Message from="assistant"><MessageContent className="w-full">
    <AgentMessageParts parts={state.parts} canvasNodeIds={canvasNodeIds} onLocateNode={onLocateNode} />
    {reconnecting ? (
      <span role="status" className="mt-1 flex items-center gap-1.5 text-xs text-accent-warning">
        <span className="size-1.5 animate-pulse rounded-full bg-current" />
        {reconnectingAttempt === 1 ? "连接中断，正在重连…" : `连接中断，第 ${reconnectingAttempt} 次重连…`}
      </span>
    ) : state.phase === "streaming" ? (
      <span role="status" className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><span className="size-1.5 animate-pulse rounded-full bg-current" />生成中…</span>
    ) : null}
    {cancelBtn}
  </MessageContent></Message>;
}

function questionsOf(request: AskUserPending["request"]) {
  if (request.questions?.length) return request.questions;
  // ponytail: 旧 pending 行只有顶层单题快照，合成一题；后端新行永远带 questions[]
  return [{ id: "q_0", question: request.question || "请补充必要信息后继续。", options: request.options, allowFreeText: request.allowFreeText }];
}

/** 存量 request_json 把 Java Map.toString 烧进 label：{label=X, value=Y} / {value=Y}。 */
const LEGACY_DUMP = /^\{(?:label=(.+), )?value=(.+)\}$/;
export function displayOptionLabel(option: AskUserOption): string {
  const match = LEGACY_DUMP.exec(option.label);
  return match ? (match[1] ?? match[2]) : option.label;
}

function AskUserQuestionnaire({ askUser, onAnswer }: { askUser: AskUserPending; onAnswer?: (answers: AskUserAnswerInput[]) => void }) {
  const cardRef = useRef<HTMLDivElement>(null);
  // 问卷可能落在消息栈下方视口外，出现时滚到可见。
  useEffect(() => { cardRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, []);
  const questions = questionsOf(askUser.request);
  const items = questions.map((question, index) => ({
    name: question.id ?? `q_${index}`,
    required: true,
    prompt: question.question,
    ...(question.reason ? { description: question.reason } : {}),
    ...(question.options?.length ? { choices: question.options.map((option) => ({ value: option.id, label: displayOptionLabel(option) })) } : {}),
    ...((question.allowFreeText ?? true) ? { input: { label: "自由回答", placeholder: "或直接输入你的回答…" } } : {}),
  }));
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onAnswer?.(items.map((item, index) => {
      const values = data.getAll(item.name).map((value) => String(value).trim()).filter(Boolean);
      const selected = questions[index].options?.filter((option) => values.includes(option.id)) ?? [];
      const freeText = values.filter((value) => !selected.some((option) => option.id === value)).join("；");
      return { questionId: item.name, optionIds: selected.map((option) => option.id), ...(freeText ? { freeText } : {}) };
    }));
  };
  return (
    <div ref={cardRef} className="w-full"><Message from="assistant"><MessageContent className="w-full">
      <Questionnaire items={items} onSubmit={handleSubmit} className="gap-3 rounded-xl border border-line-strong bg-surface-input p-3">
        {questions.length > 1 ? <QuestionnaireProgress className="text-[11px]" /> : null}
        {questions.map((question, index) => {
          const name = items[index].name;
          return (
            <QuestionnaireItem key={name} name={name} required multiple={question.multiple === true} className="gap-2">
              <QuestionnaireTitle className="mb-0 text-xs font-semibold">{question.question}</QuestionnaireTitle>
              {question.reason ? <QuestionnaireDescription className="text-[11px]">{question.reason}</QuestionnaireDescription> : null}
              <QuestionnaireChoices className="gap-1.5">
                {(question.options ?? []).map((option) => (
                  <QuestionnaireChoice key={option.id} value={option.id} defaultChecked={question.defaultChoice != null && (question.defaultChoice === displayOptionLabel(option) || question.defaultChoice === option.value)} className="min-h-9 gap-2 px-2.5 py-2 text-xs">{displayOptionLabel(option)}</QuestionnaireChoice>
                ))}
                {(question.allowFreeText ?? true) ? <QuestionnaireInput aria-label="自由回答" placeholder="或直接输入你的回答…" className="min-h-9 text-xs" /> : null}
              </QuestionnaireChoices>
              <QuestionnaireError className="mt-0 text-[11px]" />
            </QuestionnaireItem>
          );
        })}
        <QuestionnaireActions className="min-h-0">
          <QuestionnairePrevious size="sm">上一步</QuestionnairePrevious>
          <QuestionnaireNext size="sm">下一步</QuestionnaireNext>
          <QuestionnaireSubmit size="sm">提交回答</QuestionnaireSubmit>
        </QuestionnaireActions>
      </Questionnaire>
    </MessageContent></Message></div>
  );
}

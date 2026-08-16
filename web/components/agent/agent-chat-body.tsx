"use client";

// 聊天主体：AI Elements conversation/message 渲染消息栈 + parts，
// ask_user 问卷走 shadcn Questionnaire（多题、单选 + 自由回答），空态走 suggestion。

import { useEffect, useRef, type FormEvent } from "react";
import { Sparkles } from "lucide-react";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AskUserAnswerInput, AskUserPending } from "@/lib/zhiying/studio-agent/client";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
import { Questionnaire, QuestionnaireActions, QuestionnaireChoice, QuestionnaireChoices, QuestionnaireDescription, QuestionnaireError, QuestionnaireInput, QuestionnaireItem, QuestionnaireNext, QuestionnairePrevious, QuestionnaireProgress, QuestionnaireSubmit, QuestionnaireTitle } from "@/components/ui/questionnaire";
import { AgentMessageParts } from "./agent-message-parts";
import { AgentPreviewTask } from "./agent-preview-task";
import { type AgentLiveRun } from "./agent-panel-types";
import { AgentSkillCards } from "./agent-skill-cards";

export function AgentChatBody({ messages, liveRun, preview, pendingAskUser, onAskUserAnswer, onSubmit, onApply, onCancel }: {
  messages: AgentMessage[]; liveRun?: AgentLiveRun | null; preview: AgentOperationPreview | null; pendingAskUser?: AskUserPending | null; onAskUserAnswer?: (answers: AskUserAnswerInput[]) => void; onSubmit: (text: string) => void; onApply: () => void; onCancel: () => void;
}) {
  return <Conversation className="min-h-0 flex-1"><ConversationContent className="gap-3 px-4 py-3">
    {messages.length === 0 && !liveRun ? <EmptyState onSubmit={onSubmit} /> : null}
    {messages.map((message) => <MessageRow key={message.id} message={message} />)}
    {liveRun ? <LiveRunRow liveRun={liveRun} /> : null}
    {preview ? <AgentPreviewTask preview={preview} onApply={onApply} onCancel={onCancel} /> : null}
    {pendingAskUser ? <AskUserQuestionnaire askUser={pendingAskUser} onAnswer={onAskUserAnswer} /> : null}
  </ConversationContent><ConversationScrollButton /></Conversation>;
}

function EmptyState({ onSubmit }: { onSubmit: (text: string) => void }) {
  return <Empty className="py-6"><EmptyHeader><EmptyMedia variant="icon"><Sparkles /></EmptyMedia><EmptyTitle>我能帮你做什么？</EmptyTitle></EmptyHeader><EmptyContent className="max-w-md items-center">
    <AgentSkillCards onUse={(skill) => onSubmit(`使用技能「${skill.name}」帮我开始创作`)} />
  </EmptyContent></Empty>;
}

function MessageRow({ message }: { message: AgentMessage }) {
  const isUser = message.role === "user";
  return <Message from={isUser ? "user" : "assistant"}><MessageContent>
    {message.parts?.length ? <AgentMessageParts parts={message.parts} /> : <div className="whitespace-pre-wrap text-xs leading-5">{message.text}</div>}
  </MessageContent></Message>;
}

function LiveRunRow({ liveRun }: { liveRun: AgentLiveRun }) {
  const { state } = liveRun;
  if (!state.parts.length && state.phase === "streaming") return <Message from="assistant"><MessageContent><span className="animate-pulse text-xs text-muted-foreground">思考中…</span></MessageContent></Message>;
  if (!state.parts.length) return null;
  return <Message from="assistant"><MessageContent className="w-full">
    <AgentMessageParts parts={state.parts} />
    {state.phase === "streaming" ? <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><span className="size-1.5 animate-pulse rounded-full bg-current" />生成中…</span> : null}
  </MessageContent></Message>;
}

function questionsOf(request: AskUserPending["request"]) {
  if (request.questions?.length) return request.questions;
  // ponytail: 旧 pending 行只有顶层单题快照，合成一题；后端新行永远带 questions[]
  return [{ id: "q_0", question: request.question || "请补充必要信息后继续。", options: request.options, allowFreeText: request.allowFreeText }];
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
    ...(question.options?.length ? { choices: question.options.map((option) => ({ value: option.id, label: option.label })) } : {}),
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
      <Questionnaire items={items} onSubmit={handleSubmit} className="gap-3 rounded-xl border border-[#363636] bg-[#212121] p-3">
        {questions.length > 1 ? <QuestionnaireProgress className="text-[11px]" /> : null}
        {questions.map((question, index) => {
          const name = items[index].name;
          return (
            <QuestionnaireItem key={name} name={name} required multiple={question.multiple === true} className="gap-2">
              <QuestionnaireTitle className="mb-0 text-xs font-semibold">{question.question}</QuestionnaireTitle>
              {question.reason ? <QuestionnaireDescription className="text-[11px]">{question.reason}</QuestionnaireDescription> : null}
              <QuestionnaireChoices className="gap-1.5">
                {(question.options ?? []).map((option) => (
                  <QuestionnaireChoice key={option.id} value={option.id} defaultChecked={question.defaultChoice === option.label} className="min-h-9 gap-2 px-2.5 py-2 text-xs">{option.label}</QuestionnaireChoice>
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

"use client";

// Agent 面板输入区：AI Elements prompt-input 换装（PR #17 的 composer-shell
// 几何壳退役于面板场景，节点 Composer 继续用壳）。保留：mention chips /
// 预置注入 / 拖拽节点添加 mention / ESC 退出跟随 / 快捷与重发。

import { Magnet, Plus, RefreshCw } from "lucide-react";
import type { DragEvent, KeyboardEvent, RefObject } from "react";
import type { ChatStatus } from "ai";
import { PromptInput, PromptInputBody, PromptInputButton, PromptInputFooter, PromptInputSubmit, PromptInputTextarea } from "@/components/ai-elements/prompt-input";
import { ComposerChip } from "@/components/canvas/composer-shell";
import type { AgentMessage } from "@/lib/zhiying/agent-operation-model";
import type { AgentMentionItem } from "./agent-panel-types";
import type { AgentSendAttachment } from "@/lib/zhiying/studio-agent/types";

export type AgentComposerProps = {
  draft: string;
  mentions: AgentMentionItem[];
  mentionSuggestions: AgentMentionItem[];
  lastUserMessage: AgentMessage | null;
  contextTitle?: string | null;
  status?: ChatStatus;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onDraftChange: (value: string) => void;
  onTextareaKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onMention: (item: AgentMentionItem) => void;
  onRemoveMention: (id: string) => void;
  onSubmit: () => void;
  onQuickSubmit: (text: string) => void;
  onRetry: () => void;
  onDrop: (event: DragEvent<HTMLFormElement>) => void;
  onInputEscape?: () => void;
  attachments?: AgentSendAttachment[];
  attachableNode?: { id: string; label: string } | null;
  onAddNodeAttachment?: () => void;
  onRemoveAttachment?: (nodeId: string) => void;
};

export function AgentPanelComposer({
  draft, mentions, mentionSuggestions, lastUserMessage, contextTitle, status, inputRef,
  onDraftChange, onTextareaKeyDown, onMention, onRemoveMention, onSubmit, onQuickSubmit, onRetry, onDrop, onInputEscape, attachments, attachableNode, onAddNodeAttachment, onRemoveAttachment,
}: AgentComposerProps) {
  return (
    <div className="relative shrink-0 p-2" onDragOver={(event) => event.preventDefault()}>
      <PromptInput className="relative" onSubmit={() => onSubmit()} onDrop={onDrop}>
        <PromptInputBody className="relative block">
          {mentions.length > 0 ? <div className="flex flex-wrap gap-1.5 px-2 pt-2">{mentions.map((mention) => <ComposerChip key={mention.id} label={mention.label} kind={mention.kind} onRemove={() => onRemoveMention(mention.id)} />)}</div> : null}
          {attachments && attachments.length > 0 ? <div className="flex flex-wrap gap-1.5 px-2 pt-2">{attachments.map((attachment) => <ComposerChip key={attachment.nodeId} label={attachableNode && attachableNode.id === attachment.nodeId ? attachableNode.label : (attachment.nodeId ?? "")} kind="节点引用" onRemove={() => onRemoveAttachment?.(attachment.nodeId ?? "")} />)}</div> : null}
          <div className="relative px-2 pt-2">
            <PromptInputTextarea
              ref={inputRef}
              value={draft}
              placeholder={contextTitle ? `围绕「${contextTitle}」告诉 Agent 下一步…` : "开始你的创作，或者 @ 引用工作流/节点/资源"}
              className="min-h-16 rounded-xl border-none bg-transparent px-2 text-[14px] leading-[25.2px] text-[#f7f7f7] outline-none dark:bg-transparent"
              aria-label="Agent 输入"
              onChange={(event) => onDraftChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && onInputEscape) { event.preventDefault(); onInputEscape(); return; }
                onTextareaKeyDown(event);
              }}
            />
            {mentionSuggestions.length > 0 ? (
              <div className="absolute bottom-full left-2 z-20 mb-1 w-56 overflow-hidden rounded-lg border border-[#34373d] bg-[#1b1d20] shadow-[0_12px_34px_rgba(0,0,0,0.38)]">
                {mentionSuggestions.map((item) => (
                  <button key={item.id} type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-[#d9dadd] transition-[background-color,transform] duration-150 hover:bg-[#292c31] active:scale-[0.96]" onClick={() => onMention(item)}>
                    <span className="truncate">@{item.label}</span>
                    <span className="shrink-0 text-[10px] text-[#777c85]">{item.kind}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </PromptInputBody>
        <PromptInputFooter className="px-2 pb-2">
          <PromptInputButton type="button" tooltip="分析画布" onClick={() => onQuickSubmit("帮我分析当前画布状态")}><Plus className="size-4" /></PromptInputButton>
          {attachableNode ? <PromptInputButton type="button" tooltip={{ content: `引用选中节点「${attachableNode.label}」`, shortcut: "结构化上下文" }} onClick={onAddNodeAttachment}><Magnet className="size-4" /></PromptInputButton> : null}
          <PromptInputButton type="button" tooltip="重新发送上一条" onClick={onRetry} disabled={!lastUserMessage}><RefreshCw className="size-4" /></PromptInputButton>
          <div className="min-w-0 flex-1" />
          <PromptInputSubmit status={status} disabled={!draft.trim() && mentions.length === 0} aria-label="发送给 Agent" title="发送给 Agent" />
        </PromptInputFooter>
      </PromptInput>
    </div>
  );
}

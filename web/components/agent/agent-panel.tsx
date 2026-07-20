"use client";

import { Check, CornerDownLeft, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { type DragEvent, useEffect, useMemo, useRef, useState } from "react";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";

export type AgentMentionItem = { id: string; label: string; kind: string };

const agentSuggestions = [
  { label: "补一个角色节点", prompt: "添加一个角色节点" },
  { label: "接入 3D 导演台", prompt: "把当前场景接入 3D 导演台" },
  { label: "生成视频候选", prompt: "生成视频候选" },
] as const;

export function AgentPanel({
  messages,
  preview,
  canUndo,
  onSubmit,
  onApply,
  onCancel,
  onClear,
  onUndo,
  contextTitle,
  focusToken,
  mentionItems = [],
}: {
  messages: AgentMessage[];
  preview: AgentOperationPreview | null;
  canUndo: boolean;
  onSubmit: (text: string) => void;
  onApply: () => void;
  onCancel: () => void;
  onClear: () => void;
  onUndo: () => void;
  contextTitle?: string | null;
  focusToken?: number;
  mentionItems?: AgentMentionItem[];
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState("");
  const [mentions, setMentions] = useState<AgentMentionItem[]>([]);
  const mentionQuery = draft.match(/@([^\s@]*)$/u)?.[1] ?? null;
  const mentionSuggestions = useMemo(() => {
    const query = mentionQuery?.toLowerCase() ?? "";
    if (mentionQuery === null) return [];
    return mentionItems.filter((item) => item.label.toLowerCase().includes(query) || item.kind.toLowerCase().includes(query)).slice(0, 6);
  }, [mentionItems, mentionQuery]);

  useEffect(() => {
    if (focusToken) inputRef.current?.focus();
  }, [focusToken]);

  function addMention(item: AgentMentionItem) {
    setMentions((current) => current.some((mention) => mention.id === item.id) ? current : [...current, item]);
    setDraft((current) => current.replace(/@([^\s@]*)$/u, ""));
    inputRef.current?.focus();
  }

  function submitPrompt() {
    const text = draft.trim();
    const prefix = mentions.map((mention) => `@${mention.label}`).join(" ");
    const payload = [prefix, text].filter(Boolean).join(" ").trim();
    if (!payload) return;
    onSubmit(payload);
    setDraft("");
    setMentions([]);
  }

  function handleDrop(event: DragEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = event.dataTransfer.getData("application/x-zhiying-node") || event.dataTransfer.getData("application/x-zhiying-asset");
    const item = mentionItems.find((mention) => mention.id === id);
    if (item) addMention(item);
  }

  return (
    <div className="flex size-full min-h-0 flex-col bg-[#18191b] text-[#f1f1f2]">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-[#2a2c30] px-4 lg:pr-12">
        <div className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-md bg-[#e9e9ea] text-[#18191b]">
            <Sparkles className="size-3.5" />
          </span>
          <span className="text-xs font-black text-[#f1f1f2]">新对话</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="grid size-8 place-items-center rounded-md text-[#858a93] transition hover:bg-[#25272b] hover:text-white"
            onClick={onClear}
            aria-label="清空对话"
            title="清空对话"
          >
            <Trash2 className="size-3.5" />
          </button>
          <button
            type="button"
            className="grid size-8 place-items-center rounded-md text-[#858a93] transition hover:bg-[#25272b] hover:text-white disabled:opacity-40"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="撤销"
            title="撤销"
          >
            <RotateCcw className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
        <div className="space-y-3 py-3">
          {messages.length === 0 ? (
            <div className="py-8">
              <div className="text-center text-xs leading-5 text-[#777c85]">
                描述你要调整的画布动作。
                <br />
                Agent 会先给出预览。
              </div>
              <div className="mt-5 grid gap-2">
                {agentSuggestions.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className="flex items-center justify-between rounded-lg border border-[#303237] bg-[#202225] px-3 py-2 text-left text-xs font-bold text-[#c7cad0] transition hover:border-[#555a63] hover:bg-[#272a2e] hover:text-white"
                    onClick={() => onSubmit(item.prompt)}
                  >
                    <span>{item.label}</span>
                    <span className="text-[#777c85]">↗</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <div key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[92%] px-2.5 py-2 text-xs leading-5 ${
                    message.role === "user"
                      ? "rounded-[12px] rounded-br-sm bg-[#f1f1f2] text-[#18191b]"
                      : "rounded-[12px] rounded-bl-sm border border-[#303237] bg-[#202225] text-[#c9ccd2]"
                  }`}
                >
                  {message.text}
                </div>
              </div>
            ))
          )}
        </div>

        {preview ? (
          <div
            className="rounded-xl border border-[#34373d] bg-[#202124] p-3 shadow-[0_18px_60px_rgba(0,0,0,0.22)]"
            data-agent-preview
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-black text-[#f1f1f2]">操作预览</div>
                <div className="mt-1 text-[11px] leading-4 text-[#858a93]">确认后再同步到画布。</div>
              </div>
              <span className="shrink-0 rounded-full border border-[#5a451f] bg-[#332714] px-2 py-0.5 text-[10px] font-bold text-[#f0cc78]">
                待确认
              </span>
            </div>

            <div className="mt-3 space-y-2">
              {preview.operations.map((operation) => (
                <div key={operation.id} className="rounded-lg border border-[#303237] bg-[#18191b] p-2.5">
                  <div className="flex gap-2.5">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#7dd3fc] shadow-[0_0_0_3px_rgba(125,211,252,0.12)]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-[#e0e1e4]">{operation.title}</span>
                        {operation.confirmRequired ? (
                          <span className="shrink-0 rounded bg-[#4a3516] px-1.5 py-0.5 text-[10px] font-bold text-[#f0cc78]">
                            需确认
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-[11px] leading-5 text-[#9ca0a8]">{operation.summary}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md bg-[#f1f1f2] text-xs font-bold text-[#18191b] hover:bg-white"
                onClick={onApply}
              >
                <Check className="size-3.5" />
                {preview.operations.some((operation) => operation.confirmRequired) ? "确认并应用" : "应用"}
              </button>
              <button
                type="button"
                className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-[#35383e] px-2.5 text-xs font-bold text-[#858a93] hover:bg-[#2a2c30] hover:text-white"
                onClick={onCancel}
              >
                <X className="size-3.5" />
                取消
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <form
        className="shrink-0 border-t border-[#2a2c30] p-4"
        onDragOver={(event) => event.preventDefault()}
        onDrop={handleDrop}
        onSubmit={(event) => {
          event.preventDefault();
          submitPrompt();
        }}
      >
        {mentions.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {mentions.map((mention) => (
              <span key={mention.id} className="inline-flex items-center gap-1 rounded-full border border-[#3a4048] bg-[#262a30] px-2 py-1 text-[11px] font-bold text-[#cfd3da]">
                @{mention.label} · {mention.kind}
                <button type="button" className="text-[#858a93] hover:text-white" onClick={() => setMentions((current) => current.filter((item) => item.id !== mention.id))} aria-label={`移除 ${mention.label}`}>
                  ×
                </button>
              </span>
            ))}
          </div>
        ) : null}
        <div className="flex items-center gap-2 rounded-lg border border-[#3b3e44] bg-[#202225] px-2.5 py-2 focus-within:border-[#858a93]">
          <div className="relative min-w-0 flex-1">
          <input
            ref={inputRef}
            name="agent-prompt"
            autoComplete="off"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Backspace" && !draft && mentions.length) {
                event.preventDefault();
                setMentions((current) => current.slice(0, -1));
              }
              if (event.key === "Enter" && mentionSuggestions[0]) {
                event.preventDefault();
                addMention(mentionSuggestions[0]);
              }
            }}
            placeholder={contextTitle ? `围绕「${contextTitle}」告诉 Agent 下一步…` : "告诉 Agent 下一步…"}
            className="w-full bg-transparent text-xs text-[#e0e1e4] outline-none placeholder:text-[#777c85]"
          />
          {mentionSuggestions.length > 0 ? (
            <div className="absolute bottom-8 left-0 z-20 w-56 overflow-hidden rounded-lg border border-[#34373d] bg-[#1b1d20] shadow-[0_12px_34px_rgba(0,0,0,0.38)]">
              {mentionSuggestions.map((item) => (
                <button key={item.id} type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-[#d9dadd] hover:bg-[#292c31]" onClick={() => addMention(item)}>
                  <span className="truncate">@{item.label}</span>
                  <span className="shrink-0 text-[10px] text-[#777c85]">{item.kind}</span>
                </button>
              ))}
            </div>
          ) : null}
          </div>
          <button
            type="submit"
            className="grid size-7 place-items-center rounded-md bg-[#f1f1f2] text-[#18191b] hover:bg-white"
            aria-label="发送给 Agent"
            title="发送"
          >
            <CornerDownLeft className="size-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
}

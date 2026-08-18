"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { PromptInput, PromptInputBody, PromptInputTextarea } from "@/components/ai-elements/prompt-input";

type MentionOption = { id: string; label: string; kind: string };

/**
 * 画布 Composer 输入内核：AI Elements PromptInput + textarea，
 * 保留 @ mention 下拉与插入（与 Agent 面板同族，非 contenteditable）。
 */
export function ComposerTextInput({
  value,
  placeholder,
  mentions = [],
  onChange,
  onSubmit,
  onAtKey,
  className,
  expanded = false,
  autoFocus = false,
  ariaLabel = "Composer 提示词",
}: {
  value: string;
  placeholder: string;
  mentions?: MentionOption[];
  onChange: (value: string) => void;
  onSubmit: () => void;
  /** 用户输入 @ 时回调（参考拾取/素材选择器）。 */
  onAtKey?: () => void;
  className?: string;
  expanded?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);

  const filteredMentions = useMemo(() => {
    const query = mentionQuery.trim().toLocaleLowerCase();
    return query
      ? mentions.filter((mention) => `${mention.label} ${mention.kind}`.toLocaleLowerCase().includes(query))
      : mentions;
  }, [mentionQuery, mentions]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  function syncMentionState(next: string, caret: number) {
    const before = next.slice(0, caret);
    const trigger = before.lastIndexOf("@");
    if (trigger < 0) {
      setMentionOpen(false);
      setMentionQuery("");
      return;
    }
    const query = before.slice(trigger + 1);
    if (/\s/u.test(query)) {
      setMentionOpen(false);
      setMentionQuery("");
      return;
    }
    setMentionQuery(query);
    setActiveMentionIndex(0);
    setMentionOpen(mentions.length > 0);
  }

  function insertMention(option: MentionOption) {
    const input = inputRef.current;
    if (!input) return;
    const caret = input.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const after = value.slice(input.selectionEnd ?? caret);
    const trigger = before.lastIndexOf("@");
    const head = trigger >= 0 ? before.slice(0, trigger) : before;
    const next = `${head}@${option.label} ${after}`;
    const nextCaret = head.length + option.label.length + 2;
    onChange(next);
    setMentionOpen(false);
    setMentionQuery("");
    setActiveMentionIndex(0);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(nextCaret, nextCaret);
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    event.stopPropagation();
    if (mentionOpen && filteredMentions.length && event.key === "ArrowDown") {
      event.preventDefault();
      setActiveMentionIndex((index) => (index + 1) % filteredMentions.length);
      return;
    }
    if (mentionOpen && filteredMentions.length && event.key === "ArrowUp") {
      event.preventDefault();
      setActiveMentionIndex((index) => (index - 1 + filteredMentions.length) % filteredMentions.length);
      return;
    }
    if (mentionOpen && event.key === "Enter" && filteredMentions[activeMentionIndex]) {
      event.preventDefault();
      insertMention(filteredMentions[activeMentionIndex]);
      return;
    }
    if (event.key === "Escape" && mentionOpen) {
      event.preventDefault();
      setMentionOpen(false);
      setMentionQuery("");
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      onSubmit();
      return;
    }
    // 阻止 PromptInput 默认 Enter 提交；Shift+Enter / 普通 Enter 换行。
    if (event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      const input = event.currentTarget;
      const start = input.selectionStart ?? value.length;
      const end = input.selectionEnd ?? start;
      const next = `${value.slice(0, start)}\n${value.slice(end)}`;
      onChange(next);
      requestAnimationFrame(() => input.setSelectionRange(start + 1, start + 1));
      return;
    }
    if (event.key === "@") {
      onAtKey?.();
      if (mentions.length) {
        setMentionQuery("");
        setActiveMentionIndex(0);
        setMentionOpen(true);
      }
    }
  }

  return (
    <div className={`relative ${className ?? ""}`} data-composer-text-input>
      <PromptInput
        className="border-0 bg-transparent shadow-none dark:bg-transparent [:where(&)]:rounded-none [:where(&)]:p-0"
        onSubmit={() => onSubmit()}
      >
        <PromptInputBody>
          <PromptInputTextarea
            ref={inputRef}
            value={value}
            placeholder={placeholder}
            aria-label={ariaLabel}
            role="textbox"
            aria-multiline="true"
            aria-expanded={mentionOpen}
            aria-controls={mentionOpen ? "composer-mention-listbox" : undefined}
            className={expanded
              ? "min-h-0 max-h-none flex-1 resize-none border-none bg-transparent px-2 py-2 text-[14px] leading-[25.2px] text-ink outline-none placeholder:text-[#525252] dark:bg-transparent"
              : "min-h-[80px] max-h-[100px] resize-y border-none bg-transparent px-3 py-2 text-[14px] leading-[25.2px] text-ink outline-none placeholder:text-[#525252] focus-visible:ring-1 focus-visible:ring-white/20 dark:bg-transparent"}
            onChange={(event) => {
              const next = event.target.value;
              onChange(next);
              syncMentionState(next, event.target.selectionStart ?? next.length);
            }}
            onKeyDown={onKeyDown}
            onBlur={() => window.setTimeout(() => { setMentionOpen(false); setMentionQuery(""); }, 120)}
          />
        </PromptInputBody>
      </PromptInput>
      {mentionOpen && filteredMentions.length ? (
        <div id="composer-mention-listbox" className="absolute bottom-full left-2 z-30 mb-2 max-h-48 min-w-52 overflow-auto rounded-[12px] border border-line-strong bg-[#202020] p-1.5 shadow-[0_12px_28px_rgba(0,0,0,.32)]" role="listbox" aria-label="插入引用">
          {filteredMentions.map((mention, index) => (
            <button
              key={mention.id}
              type="button"
              role="option"
              aria-selected={index === activeMentionIndex}
              className={`flex w-full items-center justify-between gap-3 rounded-[8px] px-2.5 py-2 text-left text-[12px] transition-[background-color,color,transform] duration-150 hover:text-white focus-visible:outline-none active:scale-[0.96] ${index === activeMentionIndex ? "bg-white/[0.08] text-white" : "text-[#c7cad1] hover:bg-white/[0.06]"}`}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActiveMentionIndex(index)}
              onClick={() => insertMention(mention)}
            >
              <span className="truncate">@{mention.label}</span>
              <span className="shrink-0 text-[10px] text-[#777c85]">{mention.kind}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

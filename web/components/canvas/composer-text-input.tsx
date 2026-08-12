"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type MentionOption = { id: string; label: string; kind: string };

export function ComposerTextInput({
  value,
  placeholder,
  mentions = [],
  onChange,
  onSubmit,
  className,
  expanded = false,
  autoFocus = false,
}: {
  value: string;
  placeholder: string;
  mentions?: MentionOption[];
  onChange: (value: string) => void;
  onSubmit: () => void;
  className?: string;
  expanded?: boolean;
  autoFocus?: boolean;
}) {
  const inputRef = useRef<HTMLDivElement>(null);
  const mentionRangeRef = useRef<{ start: number; end: number } | null>(null);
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
    const input = inputRef.current;
    if (input && input.textContent !== value) input.textContent = value;
  }, [value]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  function emitChange() {
    onChange(inputRef.current?.textContent ?? "");
  }

  function caretOffset(input: HTMLDivElement) {
    const selection = window.getSelection();
    if (!selection?.rangeCount) return input.textContent?.length ?? 0;
    const range = selection.getRangeAt(0);
    if (!input.contains(range.commonAncestorContainer)) return input.textContent?.length ?? 0;
    const before = document.createRange();
    before.selectNodeContents(input);
    before.setEnd(range.startContainer, range.startOffset);
    return before.toString().length;
  }

  function pointAt(input: HTMLDivElement, offset: number) {
    const walker = document.createTreeWalker(input, NodeFilter.SHOW_TEXT);
    let remaining = Math.max(0, offset);
    let last: Text | null = null;
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      last = node;
      if (remaining <= node.data.length) return { node, offset: remaining };
      remaining -= node.data.length;
    }
    return last ? { node: last, offset: last.data.length } : { node: input, offset: input.childNodes.length };
  }

  function insertMention(option: MentionOption) {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    const selection = window.getSelection();
    const currentEnd = caretOffset(input);
    const text = input.textContent ?? "";
    const saved = mentionRangeRef.current;
    const end = saved && text.slice(saved.start, saved.end).startsWith("@") ? saved.end : currentEnd;
    const trigger = saved && text.slice(saved.start, saved.end).startsWith("@") ? saved.start : text.lastIndexOf("@", end - 1);
    const range = document.createRange();
    const startPoint = pointAt(input, trigger >= 0 ? trigger : end);
    const endPoint = pointAt(input, end);
    range.setStart(startPoint.node, startPoint.offset);
    range.setEnd(endPoint.node, endPoint.offset);
    range.deleteContents();
    range.insertNode(document.createTextNode(`@${option.label} `));
    range.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(range);
    setMentionOpen(false);
    setMentionQuery("");
    setActiveMentionIndex(0);
    mentionRangeRef.current = null;
    emitChange();
  }

  return (
    <div className={`relative ${className ?? ""}`}>
      {!value ? <p className="pointer-events-none absolute left-2 top-2 m-0 w-full select-none whitespace-pre-wrap text-sm leading-[1.8] text-[#525252]">{placeholder}</p> : null}
      <div
        ref={inputRef}
        role="textbox"
        aria-multiline="true"
        aria-label="Composer 提示词"
        aria-placeholder={placeholder}
        contentEditable
        spellCheck
        suppressContentEditableWarning
        data-empty={!value}
        data-placeholder={placeholder}
        aria-expanded={mentionOpen}
        className={expanded
          ? "relative z-10 size-full min-h-0 max-h-none overflow-y-auto whitespace-pre-wrap break-words pr-1.5 text-[14px] leading-[25.2px] text-[#f7f7f7] outline-none"
          : "relative z-10 -mr-2 min-h-[80px] max-h-[100px] overflow-y-auto whitespace-pre-wrap break-words pr-1.5 text-[14px] leading-[25.2px] text-[#f7f7f7] outline-none"}
        onInput={() => {
          emitChange();
          const end = caretOffset(inputRef.current!);
          const text = inputRef.current?.textContent ?? "";
          const trigger = text.lastIndexOf("@", end - 1);
          const query = trigger >= 0 ? text.slice(trigger + 1, end) : "";
          mentionRangeRef.current = trigger >= 0 && !/\s/u.test(query) ? { start: trigger, end } : null;
          setMentionQuery(query);
          setActiveMentionIndex(0);
          setMentionOpen(trigger >= 0 && !/\s/u.test(query) && mentions.length > 0);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
            event.preventDefault();
            onSubmit();
            return;
          }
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
          if (event.key === "@" && mentions.length) {
            setMentionQuery("");
            setActiveMentionIndex(0);
            setMentionOpen(true);
          }
          if (event.key === "Escape") {
            setMentionOpen(false);
            setMentionQuery("");
            mentionRangeRef.current = null;
          }
        }}
        onBlur={() => window.setTimeout(() => { setMentionOpen(false); setMentionQuery(""); mentionRangeRef.current = null; }, 120)}
      />
      {mentionOpen && filteredMentions.length ? (
        <div className="absolute bottom-full left-2 z-30 mb-2 max-h-48 min-w-52 overflow-auto rounded-[12px] border border-[#363636] bg-[#202020] p-1.5 shadow-[0_12px_28px_rgba(0,0,0,.32)]" role="listbox" aria-label="插入引用">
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

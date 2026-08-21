"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ComposerInputArea } from "./composer-shell";
import { cn } from "@/lib/utils";

type MentionOption = { id: string; label: string; kind: string };

/**
 * 画布 Composer 输入内核：原生 textarea + @ mention。
 * 不套 AI Elements PromptInput/InputGroup——其 h-8 边框壳会把 LibTV 660×192
 * 紧凑面板撑成细输入条 + 竖排底栏空壳（见 composer-shell cn 修复注释）。
 */
export function ComposerTextInput({
  value,
  placeholder,
  mentions = [],
  onChange,
  onSubmit,
  onAtKey,
  onPickMention,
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
  /** 选中某条引用：插入 token 并由父级建立引用边/资产引用（§11.23.2 双通道）。 */
  onPickMention?: (item: MentionOption & { nodeId?: string; assetId?: string }) => void;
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

  function insertMention(option: MentionOption & { nodeId?: string; assetId?: string }) {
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
    onPickMention?.(option);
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
    // 普通 Enter 换行（画布 Composer 与 LibTV 一致；提交走发送钮 / Ctrl+Enter）。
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
    <div className={cn("relative", className)} data-composer-text-input>
      <ComposerInputArea placeholder={placeholder} showPlaceholder={!value} className={expanded ? "min-h-0 flex-1 bg-surface-input" : "min-h-0 bg-transparent p-1"}>
      <textarea
        ref={inputRef}
        value={value}
        aria-label={ariaLabel}
        role="textbox"
        aria-multiline="true"
        aria-expanded={mentionOpen}
        aria-controls={mentionOpen ? "composer-mention-listbox" : undefined}
        className={cn(
          "w-full resize-none border-none bg-transparent text-[14px] leading-[25.2px] text-ink outline-none",
          expanded
            ? "min-h-0 flex-1 px-2 py-2"
            : "min-h-[80px] max-h-[100px] px-0 py-0",
        )}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next);
          syncMentionState(next, event.target.selectionStart ?? next.length);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => window.setTimeout(() => { setMentionOpen(false); setMentionQuery(""); }, 120)}
      />
      </ComposerInputArea>
      {mentionOpen && filteredMentions.length ? (
      <div id="composer-mention-listbox" className="absolute bottom-full left-2 z-30 mb-2 max-h-[224px] w-[200px] overflow-auto rounded-2xl border border-line bg-surface-popover p-1.5 shadow-pop" role="listbox" aria-label="插入引用">
          {filteredMentions.map((mention, index) => (
            <button
              key={mention.id}
              type="button"
              role="option"
              aria-selected={index === activeMentionIndex}
              className={cn(
                "flex h-9 w-full items-center justify-between gap-3 rounded-[8px] px-2.5 text-left text-[12px] transition-[background-color,color,transform] duration-150 hover:text-ink focus-visible:outline-none active:scale-[0.96]",
                index === activeMentionIndex ? "bg-white/[0.08] text-white" : "text-ink-soft hover:bg-surface-hover",
              )}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActiveMentionIndex(index)}
              onClick={() => insertMention(mention)}
            >
              <span className="truncate">@{mention.label}</span>
              <span className="shrink-0 text-[10px] text-ink-floor">{mention.kind}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

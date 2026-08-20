"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import { X } from "lucide-react";

export interface MentionItem {
  id: string;
  label: string;
  kind: string;
  thumbnail?: string;
}

export interface NodeRef {
  nodeId: string;
  label: string;
  kind: string;
}

export interface MentionInputProps {
  value: string;
  onChange: (text: string, refs: NodeRef[]) => void;
  items: MentionItem[];
  refs: NodeRef[];
  placeholder?: string;
  rows?: number;
  className?: string;
}

const KIND_COLORS: Record<string, string> = {
  character: "bg-[#15383d] text-[#8debf2] border-[#215d66]",
  scene: "bg-[#17362d] text-[#93e9bf] border-[#245b48]",
  image: "bg-[#3b2b12] text-[#f7d995] border-[#6d5224]",
  video: "bg-[#34224d] text-[#d6b8ff] border-[#5b3d86]",
  script: "bg-surface-card text-[#d1d4da] border-[#444951]",
  text: "bg-[#1e3a4a] text-[#bae6fd] border-[#3a5a73]",
  audio: "bg-[#3d2235] text-[#fbbacf] border-[#6d3a58]",
};

export function MentionInput({ value, onChange, items, refs, placeholder, rows = 3, className = "" }: MentionInputProps) {
  const [showDropdown, setShowDropdown] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Detect @query at the end of the current text
  const query = value.match(/@([^\s@]*)$/u)?.[1] ?? null;

  const suggestions = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return items
      .filter((item) => !refs.some((r) => r.nodeId === item.id))
      .filter((item) => item.label.toLowerCase().includes(q) || item.kind.toLowerCase().includes(q))
      .slice(0, 8);
  }, [items, query, refs]);

  useEffect(() => {
    setShowDropdown(query !== null && suggestions.length > 0);
    setHighlightIdx(0);
  }, [query, suggestions]);

  function selectItem(item: MentionItem) {
    // Remove the @query from text
    const cleanText = value.replace(/@([^\s@]*)$/u, "").trimEnd();
    const newRef: NodeRef = { nodeId: item.id, label: item.label, kind: item.kind };
    onChange(cleanText, [...refs, newRef]);
    setShowDropdown(false);
    textareaRef.current?.focus();
  }

  function removeRef(nodeId: string) {
    onChange(value, refs.filter((r) => r.nodeId !== nodeId));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (showDropdown) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightIdx((i) => Math.min(i + 1, suggestions.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightIdx((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter" && suggestions[highlightIdx]) {
        e.preventDefault();
        selectItem(suggestions[highlightIdx]);
      } else if (e.key === "Escape") {
        setShowDropdown(false);
      }
    }
  }

  return (
    <div className={`relative ${className}`}>
      {/* ref chips */}
      {refs.length > 0 ? (
        <div className="mb-1.5 flex flex-wrap gap-1">
          {refs.map((ref) => (
            <span
              key={ref.nodeId}
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${KIND_COLORS[ref.kind] ?? "border-line-soft bg-surface-card text-ink-muted"}`}
            >
              {ref.label}
              <button
                type="button"
                className="grid size-11 place-items-center opacity-60 hover:opacity-100 sm:size-5"
                onClick={() => removeRef(ref.nodeId)}
                aria-label={`移除 ${ref.label}`}
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value, refs)}
        onKeyDown={onKeyDown}
        placeholder={placeholder ?? "输入提示词… 输入 @ 引用画布节点"}
        rows={rows}
        className="w-full resize-none rounded-md border border-line-soft bg-surface-node p-2.5 text-xs text-ink-soft outline-none focus:border-line-strong placeholder:text-ink-floor"
      />

      {/* @ dropdown */}
      {showDropdown ? (
        <div className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-line-soft bg-[#1d1f22] p-1 shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
          {suggestions.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition ${
                idx === highlightIdx ? "bg-surface-hover text-white" : "text-ink-soft hover:bg-surface-card"
              }`}
              onClick={() => selectItem(item)}
              onMouseEnter={() => setHighlightIdx(idx)}
            >
              {item.thumbnail ? (
                <img src={item.thumbnail} alt="" className="size-7 shrink-0 rounded object-cover" />
              ) : (
                <span className={`grid size-7 shrink-0 place-items-center rounded text-[10px] font-black ${KIND_COLORS[item.kind] ?? "bg-surface-card text-ink-muted"}`}>
                  {item.kind.slice(0, 2)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{item.label}</div>
                <div className="text-[10px] text-ink-floor">{item.kind}</div>
              </div>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

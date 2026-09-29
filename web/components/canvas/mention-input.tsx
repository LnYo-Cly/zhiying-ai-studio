"use client";

import { MENTION_KIND_COLORS } from "./composer-mention-extension";
import { useState, useMemo, useRef, useEffect } from "react";
import { X } from "lucide-react";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";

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

// 调色板与 Composer chip 同源（composer-mention-extension），补 panels 用到的
// scene/script 两类；避免两份近似色值各自漂移。
const KIND_COLORS: Record<string, string> = {
  ...MENTION_KIND_COLORS,
  scene: "border-teal-400/30 bg-teal-400/10 text-teal-300",
  script: "border-line bg-surface-card text-ink-muted",
};
const FALLBACK_COLOR = "border-line-soft bg-surface-card text-ink-muted";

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
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${KIND_COLORS[ref.kind] ?? FALLBACK_COLOR}`}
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
        name="mention-input"
        value={value}
        onChange={(e) => onChange(e.target.value, refs)}
        onKeyDown={onKeyDown}
        placeholder={placeholder ?? "输入提示词… 输入 @ 引用画布节点"}
        rows={rows}
        className="w-full resize-none rounded-md border border-line-soft bg-surface-node p-2.5 text-xs text-ink-soft outline-none focus:border-line-strong placeholder:text-ink-floor"
      />

      {/* @ dropdown */}
      {showDropdown ? (
        <div className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-line-soft bg-surface-popover p-1 shadow-pop">
          {suggestions.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition ${
                idx === highlightIdx ? "bg-surface-hover text-ink" : "text-ink-soft hover:bg-surface-card"
              }`}
              onClick={() => selectItem(item)}
              onMouseEnter={() => setHighlightIdx(idx)}
            >
              {item.thumbnail ? (
                <DeliveryImage src={item.thumbnail} alt="" className="size-7 shrink-0 rounded object-cover" />
              ) : (
                <span className={`grid size-7 shrink-0 place-items-center rounded text-[10px] font-black ${KIND_COLORS[item.kind] ?? FALLBACK_COLOR}`}>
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

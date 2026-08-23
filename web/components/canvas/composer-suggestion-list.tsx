"use client";

import { forwardRef, useImperativeHandle, useState, type ForwardRefExoticComponent, type RefAttributes } from "react";
import { createPortal } from "react-dom";

import { mentionChipClass } from "./composer-mention-extension";

/**
 * TipTap suggestion 弹出层（React）：
 * 由 Mention extension 的 suggestion plugin 驱动生命周期，
 * 本组件只负责渲染——items/高亮/键盘由 plugin 管理。
 */

export type SuggestionItem = { id: string; label: string; kind: string };

export type SuggestionListRef = {
  onKeyDown: (props: { event: KeyboardEvent }) => boolean;
};

type SuggestionListProps = {
  items: SuggestionItem[];
  command: (item: SuggestionItem) => void;
  /** 光标定位（fixed）：由 suggestion clientRect 计算。 */
  style?: React.CSSProperties;
};

export const ComposerSuggestionList: ForwardRefExoticComponent<SuggestionListProps & RefAttributes<SuggestionListRef>> =
  forwardRef<SuggestionListRef, SuggestionListProps>(({ items, command, style }, ref) => {
    const [selectedIndex, setSelectedIndex] = useState(0);

    useImperativeHandle(ref, () => ({
      onKeyDown: ({ event }) => {
        if (event.key === "ArrowDown") {
          setSelectedIndex((i) => (i + 1) % items.length);
          return true;
        }
        if (event.key === "ArrowUp") {
          setSelectedIndex((i) => (i - 1 + items.length) % items.length);
          return true;
        }
        if (event.key === "Enter") {
          if (items[selectedIndex]) command(items[selectedIndex]);
          return true;
        }
        return false;
      },
    }));

    if (items.length === 0) return null;

    return createPortal(
      <div
        className="fixed z-50 w-[200px] overflow-hidden rounded-2xl border border-line bg-surface-popover p-1.5 shadow-pop"
        style={style}
        role="listbox"
        aria-label="引用建议"
        data-composer-suggestion-list
      >
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={index === selectedIndex}
            className={`flex h-9 w-full items-center justify-between gap-2 rounded-[8px] px-2.5 text-left text-[12px] transition ${
              index === selectedIndex ? "bg-surface-hover text-ink" : "text-ink-soft hover:bg-surface-hover"
            }`}
            onClick={() => command(item)}
          >
            <span className="truncate">@{item.label}</span>
            <span className={`shrink-0 rounded border px-1 text-[9px] font-bold ${mentionChipClass(item.kind)}`}>
              {item.kind}
            </span>
          </button>
        ))}
      </div>,
      document.body,
    );
  });

ComposerSuggestionList.displayName = "ComposerSuggestionList";

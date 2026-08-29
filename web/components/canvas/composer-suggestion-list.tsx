"use client";

import { forwardRef, useImperativeHandle, useState, type ForwardRefExoticComponent, type RefAttributes } from "react";
import { createPortal } from "react-dom";

import { mentionChipClass } from "./composer-mention-extension";

/**
 * TipTap suggestion 弹出层（React）：
 * 由 Mention extension 的 suggestion plugin 驱动生命周期，
 * 本组件只负责渲染——items/高亮/键盘由 plugin 管理。
 */

export type SuggestionItem = { id: string; label: string; kind: string; previewUrl?: string };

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
        className="fixed z-50 w-[240px] overflow-hidden rounded-2xl border border-line bg-surface-popover p-1.5 shadow-pop"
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
            className={`flex h-11 w-full items-center gap-2.5 rounded-[8px] px-2 text-left text-[12px] transition ${
              index === selectedIndex ? "bg-surface-hover text-ink" : "text-ink-soft hover:bg-surface-hover"
            }`}
            onClick={() => command(item)}
          >
            {/* 媒体预览缩略（§11.23.2：图片/视频节点一眼可辨） */}
            <span className={`grid size-8 shrink-0 place-items-center overflow-hidden rounded-md ${index === selectedIndex ? "bg-surface-card" : "bg-surface-node"}`}>
              {item.previewUrl ? (
                <img src={item.previewUrl} alt="" className="size-full object-cover" loading="lazy" />
              ) : (
                <span className={`size-2 rounded-sm ${mentionChipClass(item.kind)}`} aria-hidden="true" />
              )}
            </span>
            <span className="min-w-0 flex-1 truncate">@{item.label}</span>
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

"use client";

import { forwardRef, useImperativeHandle, useRef, type ForwardRefExoticComponent, type RefAttributes } from "react";

import { mentionChipClass } from "./composer-mention-extension";
import { SuggestionListbox, type SuggestionListboxHandle } from "./suggestion-listbox";
import { DeliveryImage } from "./asset-delivery-media";

/**
 * TipTap suggestion 弹出层（React）：
 * 由 Mention extension 的 suggestion plugin 驱动生命周期，
 * 本组件只负责渲染——items/高亮/键盘由 plugin 管理；
 * 列表本体收敛到共享件 suggestion-listbox（同一能力单实现）。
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
    const handleRef = useRef<SuggestionListboxHandle>(null);

    useImperativeHandle(ref, () => ({
      onKeyDown: ({ event }) => handleRef.current?.onKeyDown(event) ?? false,
    }));

    if (items.length === 0) return null;

    return (
      <SuggestionListbox
        portal
        handleRef={handleRef}
        items={items}
        onSelect={(item) => command(item)}
        style={style}
        aria-label="引用建议"
        data-composer-suggestion-list
        className="fixed z-50 w-[240px] overflow-hidden rounded-2xl border border-line bg-surface-popover p-1.5 shadow-pop"
        getOptionProps={(_item, { active }) => ({
          className: `h-11 gap-2.5 rounded-[8px] px-2 text-[12px] transition ${active ? "bg-surface-hover text-ink" : "text-ink-soft hover:bg-surface-hover"}`,
        })}
        renderItem={(item, { active }) => (
          <>
            {/* 媒体预览缩略（§11.23.2：图片/视频节点一眼可辨） */}
            <span className={`grid size-8 shrink-0 place-items-center overflow-hidden rounded-md ${active ? "bg-surface-card" : "bg-surface-node"}`}>
              {item.previewUrl ? (
                <DeliveryImage src={item.previewUrl} alt="" className="size-full object-cover" loading="lazy" />
              ) : (
                <span className={`size-2 rounded-sm ${mentionChipClass(item.kind)}`} aria-hidden="true" />
              )}
            </span>
            <span className="min-w-0 flex-1 truncate">@{item.label}</span>
            <span className={`shrink-0 rounded border px-1 text-[9px] font-bold ${mentionChipClass(item.kind)}`}>
              {item.kind}
            </span>
          </>
        )}
      />
    );
  });

ComposerSuggestionList.displayName = "ComposerSuggestionList";

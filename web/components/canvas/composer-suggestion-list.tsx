"use client";

import { forwardRef, useImperativeHandle, useMemo, useRef, type ForwardRefExoticComponent, type RefAttributes } from "react";

import { nodeKindMeta } from "@/components/create/canvas/canvas-types";
import type { ComposerMentionItem } from "./composer-mention-extension";
import {
  ComposerCommandMenu,
  commandSourceColor,
  type ComposerCommandItem,
  type ComposerCommandMenuHandle,
} from "./composer-command-menu";

/**
 * TipTap suggestion 宿主适配层（React）：
 * 由 Mention extension 的 suggestion plugin 驱动生命周期，本组件只负责渲染——
 * items/query/键盘由插件管理（↑↓/Enter/Esc 经 handleRef 转发给共享面板）。
 * 面板体收敛到共享件 composer-command-menu（与 Agent 面板同一件）。
 */

export type SuggestionItem = ComposerMentionItem;
export type SuggestionCommandItem = ComposerMentionItem & ComposerCommandItem;

export type SuggestionListRef = {
  onKeyDown: (props: { event: KeyboardEvent }) => boolean;
};

type SuggestionListProps = {
  items: SuggestionItem[];
  command: (item: SuggestionItem) => void;
  /** 光标锚点：suggestion clientRect（虚拟锚，跟随光标）。 */
  rect: DOMRect | null;
  /** 受控查询词（草稿尾 @词）；面板搜索框另有本地过滤，不回写此处。 */
  query: string;
};

/** refClass → 面板 source；节点 kind → 本地化徽章/图标/来源色。行色随 mention 进编辑器内联 chip。 */
function toCommandItem(item: ComposerMentionItem): SuggestionCommandItem {
  const source = item.refClass ?? "node";
  const meta = nodeKindMeta[item.kind as keyof typeof nodeKindMeta];
  const Icon = meta?.icon;
  return {
    ...item,
    source,
    kindLabel: meta?.label ?? item.kind,
    color: commandSourceColor(source),
    icon: Icon ? <Icon className="size-4" /> : undefined,
  };
}

export const ComposerSuggestionList: ForwardRefExoticComponent<SuggestionListProps & RefAttributes<SuggestionListRef>> =
  forwardRef<SuggestionListRef, SuggestionListProps>(({ items, command, rect, query }, ref) => {
    const handleRef = useRef<ComposerCommandMenuHandle>(null);
    const menuItems = useMemo(() => items.map(toCommandItem), [items]);
    const anchor = useMemo(() => (rect ? { getBoundingClientRect: () => rect } : null), [rect]);

    useImperativeHandle(ref, () => ({
      onKeyDown: ({ event }) => handleRef.current?.onKeyDown(event) ?? false,
    }));

    return (
      <ComposerCommandMenu
        open
        anchor={anchor}
        side="bottom"
        items={menuItems}
        query={query}
        onSelect={(item) => command(item)}
        handleRef={handleRef}
        listAriaLabel="引用建议"
        optionIdPrefix="composer-suggestion-option"
        className="w-72"
      />
    );
  });

ComposerSuggestionList.displayName = "ComposerSuggestionList";

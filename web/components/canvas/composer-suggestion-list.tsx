"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ForwardRefExoticComponent, type RefAttributes } from "react";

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
 *
 * 参数折叠：参数枚举默认只出一行「当前生效值」摘要（画幅/清晰度/张数…），
 * 点摘要或面板搜索参数值时才展开枚举；选中参数仍原样回调 command（commit 链路不变）。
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
    const [paramsExpanded, setParamsExpanded] = useState(false);
    // 面板搜索框是本地过滤（不回写宿主 query），折叠判定必须跟随它：搜索参数值时直接出枚举。
    const [search, setSearch] = useState(query);
    useEffect(() => { setSearch(query); }, [query]);

    const visibleItems = useMemo(() => {
      if (!items.some((item) => item.paramSummary)) return items;
      if (search.trim()) return items.filter((item) => !item.paramSummary);
      if (paramsExpanded) return items.map((item) => (item.paramSummary ? { ...item, description: "收起参数" } : item));
      return items
        .filter((item) => !(item.refClass === "param" && !item.paramSummary))
        .map((item) => (item.paramSummary ? { ...item, description: "展开全部参数" } : item));
    }, [items, paramsExpanded, search]);
    const menuItems = useMemo(() => visibleItems.map(toCommandItem), [visibleItems]);
    const anchor = useMemo(() => (rect ? { getBoundingClientRect: () => rect } : null), [rect]);

    const handleSelect = useCallback((item: SuggestionCommandItem) => {
      if (item.paramSummary) { setParamsExpanded((value) => !value); return; }
      command(item);
    }, [command]);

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
        onQueryChange={setSearch}
        onSelect={handleSelect}
        handleRef={handleRef}
        listAriaLabel="引用建议"
        optionIdPrefix="composer-suggestion-option"
        className="w-72"
      />
    );
  });

ComposerSuggestionList.displayName = "ComposerSuggestionList";

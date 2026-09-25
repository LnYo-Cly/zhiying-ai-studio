"use client";

import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

/**
 * 共享建议列表（@ 引用 / 素材选择四胞胎收敛件）：
 * 只负责 listbox 呈现 + 高亮/点选/键盘导航；锚定定位、数据源、选中回写均由调用方持有。
 * IME 组词、Esc/Tab 不属于本件职责——事件流由宿主输入框或 suggestion 插件自管。
 */

export type SuggestionListboxHandle = {
  /** ↑↓ 环绕移动高亮、Enter 选中当前项；返回 true = 已消费，其他键一律 false 交还调用方。 */
  onKeyDown: (event: { key: string }) => boolean;
};

export type SuggestionOptionState = { active: boolean; index: number };

export type SuggestionListboxProps<T> = Omit<
  React.ComponentPropsWithoutRef<"div">,
  "onSelect" | "children" | "role"
> & {
  items: readonly T[];
  /** 受控高亮位；null = 无高亮态（纯点选列表）；省略 = 内部自管（初始 0）。 */
  activeIndex?: number | null;
  /** 高亮位变化（hover / 键盘）；受控调用方接回自己的 state。 */
  onActiveIndexChange?: (index: number) => void;
  /** 选中（点击或 Enter）。 */
  onSelect: (item: T, index: number) => void;
  /** 行内容（label/徽章/缩略图等行内结构由调用方给）。 */
  renderItem: (item: T, state: SuggestionOptionState) => ReactNode;
  /** 行 key；缺省取 item.id ?? index。 */
  getItemKey?: (item: T, index: number) => React.Key;
  /** 行级 DOM 属性（id、data-* 、className 等）；role/aria-selected/事件由本件固定。 */
  getOptionProps?: (item: T, state: SuggestionOptionState) => Record<string, unknown>;
  /** 键盘导航句柄（TipTap suggestion 等命令式宿主用）。 */
  handleRef?: Ref<SuggestionListboxHandle>;
  /** 挂 document.body（fixed 定位/floating 场景用）。 */
  portal?: boolean;
  /** 附加内容（空态提示等），渲染在选项之前。 */
  children?: ReactNode;
};

function defaultItemKey<T>(item: T, index: number): React.Key {
  const id = (item as { id?: React.Key } | null | undefined)?.id;
  return id ?? index;
}

export function SuggestionListbox<T>({
  items,
  activeIndex,
  onActiveIndexChange,
  onSelect,
  renderItem,
  getItemKey,
  getOptionProps,
  handleRef,
  portal = false,
  children,
  className,
  ...rest
}: SuggestionListboxProps<T>) {
  const controlled = activeIndex !== undefined;
  const [internalIndex, setInternalIndex] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  const clamp = (i: number) => (items.length ? Math.min(Math.max(i, 0), items.length - 1) : 0);
  const index = controlled ? (activeIndex === null ? -1 : clamp(activeIndex)) : clamp(internalIndex);

  const setActive = (next: number) => {
    if (activeIndex === null) return;
    if (!controlled) setInternalIndex(next);
    onActiveIndexChange?.(next);
  };

  // 滚动跟随：高亮项滚入可视区（block:nearest，已可见时无副作用）。
  useEffect(() => {
    if (index < 0) return;
    const el = listRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[index];
    el?.scrollIntoView?.({ block: "nearest" });
  }, [index]);

  useImperativeHandle(
    handleRef,
    () => ({
      onKeyDown: (event) => {
        const count = items.length;
        if (!count) return false;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          const delta = event.key === "ArrowDown" ? 1 : -1;
          const from = index < 0 ? (delta > 0 ? -1 : 0) : index;
          setActive((from + delta + count) % count);
          return true;
        }
        if (event.key === "Enter") {
          const pickIndex = index < 0 ? 0 : Math.min(index, count - 1);
          const item = items[pickIndex];
          if (item !== undefined) onSelect(item, pickIndex);
          return true;
        }
        return false;
      },
    }),
    [handleRef, index, items, onSelect, controlled, activeIndex, onActiveIndexChange],
  );

  const box = (
    <div ref={listRef} role="listbox" className={className} {...rest}>
      {children}
      {items.map((item, i) => {
        const state: SuggestionOptionState = { active: i === index, index: i };
        const { className: optionClassName, ...optionRest } = getOptionProps?.(item, state) ?? {};
        return (
          <button
            key={getItemKey ? getItemKey(item, i) : defaultItemKey(item, i)}
            type="button"
            {...(optionRest as React.ComponentPropsWithoutRef<"button">)}
            role="option"
            aria-selected={state.active}
            data-suggestion-option={i}
            className={cn("flex w-full items-center text-left", optionClassName as string)}
            onMouseEnter={() => setActive(i)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelect(item, i)}
          >
            {renderItem(item, state)}
          </button>
        );
      })}
    </div>
  );

  return portal && typeof document !== "undefined" ? createPortal(box, document.body) : box;
}

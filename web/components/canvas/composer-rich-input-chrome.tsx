"use client";

import { createRoot } from "react-dom/client";

import { autolinkTokenLabel } from "@/lib/zhiying/autolink";
import type { ComposerAutolinkHint } from "./composer-autolink";
import { ComposerSuggestionList, type SuggestionListRef, type SuggestionItem } from "./composer-suggestion-list";

export type SuggestionListHostProps = {
  items: SuggestionItem[];
  command: (item: SuggestionItem) => void;
  clientRect?: (() => DOMRect | null) | null;
  /** 当前 @query（草稿尾词）；面板搜索框另有本地过滤，不回写文档。 */
  query: string;
};

/**
 * TipTap suggestion React 渲染器（手动 root，不依赖 ReactRenderer 包）。
 * 组件常驻：onUpdate 走 update() 原位刷新而非整树重建（面板内部搜索框保持焦点）。
 */
export function createSuggestionList(init: SuggestionListHostProps) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const ref = { current: null as SuggestionListRef | null };
  let current = init;
  const render = () => {
    root.render(
      <ComposerSuggestionList
        ref={{ get current() { return ref.current; }, set current(v: SuggestionListRef | null) { ref.current = v; } } as never}
        items={current.items}
        command={current.command}
        rect={current.clientRect?.() ?? null}
        query={current.query}
      />,
    );
  };
  render();
  return {
    ref,
    update: (next: Partial<SuggestionListHostProps>) => {
      current = { ...current, ...next };
      render();
    },
    destroy: () => {
      root.unmount();
      container.remove();
    },
  };
}

/** AutoLink 提示条：光标处别名 → 单条转换；存在命中 → 一键全文引用。 */
export function ComposerAutolinkBar({
  hint,
  count,
  onApplyHint,
  onApplyAll,
}: {
  hint: ComposerAutolinkHint | null;
  count: number;
  onApplyHint: () => void;
  onApplyAll: () => void;
}) {
  if (!hint && count <= 0) return null;
  return (
    <div className="mb-1 flex items-center gap-1.5" data-autolink-hint>
      {hint ? (
        <button
          type="button"
          className="rounded-full border border-accent-info/40 bg-accent-info/10 px-2 py-0.5 text-[10px] text-accent-info hover:bg-accent-info/20"
          onClick={onApplyHint}
        >
          {hint.hit.matched} → @{autolinkTokenLabel(hint.hit.reference)}
        </button>
      ) : null}
      {count > 0 ? (
        <button
          type="button"
          className="rounded-full border border-line bg-surface-card px-2 py-0.5 text-[10px] text-ink-muted hover:text-ink"
          onClick={onApplyAll}
        >
          一键引用（{count}）
        </button>
      ) : null}
    </div>
  );
}

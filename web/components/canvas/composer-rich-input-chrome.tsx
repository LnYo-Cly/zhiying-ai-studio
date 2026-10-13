"use client";

import { X } from "lucide-react";
import { createRoot } from "react-dom/client";

import { autolinkTokenLabel } from "@/lib/zhiying/autolink";
import { mentionChipClass } from "./composer-mention-extension";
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

export interface ComposerChip {
  id: string;
  label: string;
  kind: string;
  pos: number;
  stale?: boolean;
}

/** B：chip 栏（派生视图，X 删 = 删 doc 里的 Mention 节点）。 */
export function ComposerMentionChips({ chips, onRemove }: { chips: ComposerChip[]; onRemove: (pos: number) => void }) {
  if (!chips.length) return null;
  return (
    <div className="mb-1.5 flex flex-wrap gap-1" data-composer-chips>
      {chips.map((chip) => (
        <span
          key={`${chip.pos}_${chip.id}`}
          title={chip.stale ? "对应引用已移除——可点 X 删除此标记" : undefined}
          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${chip.stale ? "border-dashed border-line text-ink-floor line-through opacity-60" : mentionChipClass()}`}
        >
          {chip.label}
          <button
            type="button"
            className="grid size-4 place-items-center opacity-60 hover:opacity-100"
            onClick={() => onRemove(chip.pos)}
            aria-label={`移除 ${chip.label}`}
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        </span>
      ))}
    </div>
  );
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

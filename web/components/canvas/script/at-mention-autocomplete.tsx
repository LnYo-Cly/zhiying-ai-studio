"use client";

/**
 * T3 @ 点名补全（提示词 textarea 用）：
 * 输入 @ 弹资产候选建议条——固定在 textarea 下方不跟随光标
 * （ponytail: 光标内联浮层定位复杂度高，键盘优先的下方建议条覆盖主路径，要浮动跟随再升级），
 * 继续输入过滤、↑↓ 移动、Enter/Tab 插入 `@名称 `、Esc/失焦关闭。
 * query 解析/过滤/回写为纯函数独立导出，供测试与消费端复用；
 * 列表本体收敛到共享件 suggestion-listbox（同一能力单实现）。
 */

import { SuggestionListbox } from "../suggestion-listbox";

export type AtMentionCandidate = {
  id: string;
  label: string;
  kind: "character" | "scene" | "style" | "composition";
};

const KIND_BADGES: Record<AtMentionCandidate["kind"], { label: string; cls: string }> = {
  character: { label: "角色", cls: "bg-accent-info/10 text-accent-info" },
  scene: { label: "场景", cls: "bg-violet-400/10 text-violet-300" },
  style: { label: "风格", cls: "bg-accent-warning/10 text-accent-warning" },
  composition: { label: "构图", cls: "bg-accent-success/10 text-accent-success" },
};

/** 光标处的 @ 查询词：光标前最近一个 @ 到光标间的连续词（遇空白/第二个 @ 作废）→ query，否则 null。 */
export function atMentionQuery(text: string, caret: number): string | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  const query = before.slice(at + 1);
  return /[\s@]/.test(query) ? null : query;
}

/** 按查询词过滤候选（label 包含匹配、大小写不敏感；空查询全量），最多 8 条。 */
export function filterAtMentionCandidates(candidates: AtMentionCandidate[], query: string): AtMentionCandidate[] {
  const q = query.trim().toLowerCase();
  const hits = q ? candidates.filter((c) => c.label.toLowerCase().includes(q)) : [...candidates];
  return hits.slice(0, 8);
}

/** 选中回写：光标处 `@query` 段替换为 `@label `（带尾随空格），返回新文本与新光标位。 */
export function applyAtMention(text: string, caret: number, label: string): { text: string; caret: number } {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  const start = at < 0 ? caret : at;
  const inserted = `@${label} `;
  return { text: text.slice(0, start) + inserted + text.slice(caret), caret: start + inserted.length };
}

/** 建议条（受控）：候选 + 高亮位 + 点选回调；选项 onMouseDown 阻断失焦由共享件统一，textarea 不丢焦点。 */
export function AtMentionAutocomplete({ candidates, activeIndex, onPick }: {
  candidates: AtMentionCandidate[];
  activeIndex: number;
  onPick: (candidate: AtMentionCandidate) => void;
}) {
  return (
    <SuggestionListbox
      items={candidates}
      activeIndex={activeIndex}
      onSelect={(candidate) => onPick(candidate)}
      aria-label="资产引用候选"
      data-at-mention-list
      className="mt-1 max-h-28 overflow-y-auto rounded-lg border border-line-strong bg-surface-card p-0.5"
      getOptionProps={(candidate, { active }) => ({
        "data-at-mention-item": candidate.id,
        className: `gap-1.5 rounded px-1.5 py-1 text-[11px] ${active ? "bg-surface-hover text-ink" : "text-ink-soft hover:bg-surface-hover/60"}`,
      })}
      renderItem={(candidate) => (
        <>
          <span className="min-w-0 flex-1 truncate">{candidate.label}</span>
          <span className={`shrink-0 rounded px-1 text-[11px] font-bold ${KIND_BADGES[candidate.kind].cls}`}>{KIND_BADGES[candidate.kind].label}</span>
        </>
      )}
    />
  );
}

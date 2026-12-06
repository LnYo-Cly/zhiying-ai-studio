"use client";

import { X } from "lucide-react";
import type { AgentQueuedMessage } from "./agent-panel-types";

type Props = {
  items: AgentQueuedMessage[];
  /** 出队那条发送失败：队列暂停，等用户确认后端恢复再继续。 */
  paused?: boolean;
  onRemove: (id: string) => void;
  onResume?: () => void;
};

/** 输入框上方的排队列表：本轮结束后按顺序自动发送，每条可撤回。 */
export function AgentQueuedMessages({ items, paused = false, onRemove, onResume }: Props) {
  if (!items.length) return null;
  return (
    <section aria-label="排队消息" className="shrink-0 border-t border-line-soft bg-surface-input px-4 py-1.5">
      <div className="flex items-center justify-between gap-2">
        <p className={paused ? "text-[11px] font-medium text-accent-warning" : "text-[11px] text-ink-muted"} role={paused ? "alert" : undefined}>
          {paused ? `上一条发送失败，已暂停 ${items.length} 条排队消息` : `排队中 ${items.length} 条 · 本轮结束后依次发送`}
        </p>
        {paused && onResume ? (
          <button type="button" className="shrink-0 text-[11px] font-bold text-ink-soft underline-offset-2 hover:underline" onClick={onResume}>继续发送</button>
        ) : null}
      </div>
      <ol className="mt-1 flex flex-col gap-1">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-2 rounded-md border border-line-soft bg-surface-card px-2 py-1 text-[12px] text-ink">
            <span className="min-w-0 flex-1 truncate" title={item.text}>{item.text || `（${item.attachments?.length ?? 0} 个附件）`}</span>
            <button
              type="button"
              aria-label={`撤回排队消息：${item.text}`}
              className="shrink-0 rounded p-0.5 text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
              onClick={() => onRemove(item.id)}
            ><X className="size-3.5" /></button>
          </li>
        ))}
      </ol>
    </section>
  );
}

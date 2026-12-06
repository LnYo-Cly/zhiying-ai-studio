"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { CanvasComment } from "@/lib/zhiying/canvas-comments-api";
import type { ProjectMember } from "@/lib/zhiying/project-members-api";

/** 展开后的根评论审阅串：回复列表、回复框、指派人、解决/重开。 */
export function CanvasCommentThread({ root, replies, members, onReply, onAssign, onResolve, onReopen }: {
  root: CanvasComment;
  replies: CanvasComment[];
  members: ProjectMember[];
  onReply: (rootId: string, body: string) => Promise<void>;
  onAssign: (rootId: string, userId: string | null) => Promise<void>;
  onResolve: (rootId: string) => Promise<void>;
  onReopen: (rootId: string) => Promise<void>;
}) {
  const [reply, setReply] = useState("");
  const submit = async () => {
    if (!reply.trim()) return;
    await onReply(root.id, reply.trim());
    setReply("");
  };
  return (
    <div className="absolute left-7 top-0 w-72 rounded-xl border border-line bg-surface-popover/95 p-2.5 shadow-lg backdrop-blur-sm" data-comment-thread={root.id}>
      <p className="text-[11px] font-bold text-ink-muted">{root.authorName} · {formatTime(root.createdAt)}</p>
      <p className={`mt-1 text-xs leading-5 ${root.resolved ? "text-ink-floor line-through" : "text-ink"}`}>{root.body}</p>
      {root.nodeId ? <p className="mt-1 truncate text-[11px] text-ink-floor">锚定节点 {root.nodeId}</p> : null}
      <div className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-muted">
        <label htmlFor={`assignee-${root.id}`} className="shrink-0">指派给</label>
        <select
          id={`assignee-${root.id}`}
          value={root.assigneeUserId ?? ""}
          onChange={(event) => void onAssign(root.id, event.target.value || null)}
          className="min-w-0 flex-1 rounded-lg border border-line bg-surface-input px-1.5 py-0.5 text-[11px] text-ink"
          data-comment-assignee={root.id}
        >
          <option value="">未指派</option>
          {members.map((member) => <option key={member.userId} value={member.userId}>{member.displayName || member.email}</option>)}
        </select>
      </div>
      {root.assigneeName ? <p className="mt-1 text-[11px] text-accent-warning">当前指派：{root.assigneeName}</p> : null}
      {root.resolved && root.resolvedByName ? <p className="mt-1 text-[11px] text-accent-success">解决人：{root.resolvedByName}</p> : null}
      <div className="mt-2 max-h-40 divide-y divide-line-soft/60 overflow-y-auto border-t border-line-soft pt-1" data-comment-replies={root.id}>
        {replies.map((item) => (
          <div key={item.id} className="py-1.5">
            <p className="text-[11px] font-semibold text-ink-muted">{item.authorName} · {formatTime(item.createdAt)}</p>
            <p className="mt-0.5 text-xs leading-4 text-ink">{item.body}</p>
          </div>
        ))}
        {replies.length === 0 ? <p className="py-1.5 text-[11px] text-ink-floor">暂无回复</p> : null}
      </div>
      <textarea
        name={`canvas-comment-reply-${root.id}`}
        value={reply}
        onChange={(event) => setReply(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void submit(); } }}
        placeholder="回复…（Enter 发送）"
        className="mt-1.5 min-h-12 w-full resize-none rounded-lg border border-line bg-surface-input px-2 py-1.5 text-xs text-ink outline-none placeholder:text-ink-floor focus-visible:ring-2 focus-visible:ring-line-strong"
        data-comment-reply-input={root.id}
      />
      <div className="mt-1.5 flex items-center justify-between gap-1">
        {root.resolved
          ? <button type="button" onClick={() => void onReopen(root.id)} className="text-[11px] text-accent-warning hover:opacity-80" data-comment-reopen={root.id}>重新打开</button>
          : <button type="button" onClick={() => void onResolve(root.id)} className="flex items-center gap-1 text-[11px] text-accent-success hover:opacity-80" data-comment-resolve={root.id}>标记已解决</button>}
        <Button type="button" size="sm" onClick={() => void submit()} disabled={!reply.trim()} className="h-6 px-2.5 text-[11px] font-bold" data-comment-reply-send={root.id}>回复</Button>
      </div>
    </div>
  );
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MessageSquare } from "lucide-react";
import {
  addCanvasComment, assignCanvasComment, listCanvasComments,
  reopenCanvasComment, resolveCanvasComment, type CanvasComment,
} from "@/lib/zhiying/canvas-comments-api";
import { loadProjectMembers, type ProjectMember } from "@/lib/zhiying/project-members-api";
import { CanvasCommentThread } from "./canvas-comment-thread";

/** 画布评论层（P2）：pin 锚定 canvas*zoom+pan；扁平响应在此按 parentId 分组。 */
export function CanvasCommentsLayer({ projectId, currentUserId, commentMode, canvasZoom, canvasPan, pendingAnchor, onPendingConsumed, onCountChange }: {
  projectId: string;
  currentUserId: string;
  commentMode: boolean;
  canvasZoom: number;
  canvasPan: { x: number; y: number };
  pendingAnchor: { x: number; y: number; nodeId: string | null } | null;
  onPendingConsumed: () => void;
  onCountChange?: (unresolved: number) => void;
}) {
  const [comments, setComments] = useState<CanvasComment[]>([]);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [newAssignee, setNewAssignee] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "assigned_to_me" | "unresolved">("all");

  const reload = useCallback(() => {
    listCanvasComments(projectId).then((next) => {
      setComments(next);
      onCountChange?.(next.filter((comment) => !comment.parentId && !comment.resolved).length);
    }).catch(() => undefined);
  }, [projectId, onCountChange]);

  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    const onFocus = () => reload();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reload]);
  useEffect(() => {
    loadProjectMembers(projectId).then((list) => setMembers(list.members)).catch(() => setMembers([]));
  }, [projectId]);
  useEffect(() => {
    if (!pendingAnchor) return;
    setOpenId("__new__");
    setDraft("");
    setNewAssignee(null);
  }, [pendingAnchor]);

  const roots = useMemo(() => comments.filter((comment) => !comment.parentId), [comments]);
  const repliesByRoot = useMemo(() => {
    const groups = new Map<string, CanvasComment[]>();
    for (const comment of comments) {
      if (!comment.parentId) continue;
      groups.set(comment.parentId, [...(groups.get(comment.parentId) ?? []), comment]);
    }
    return groups;
  }, [comments]);
  const visible = roots.filter((comment) => {
    if (filter === "assigned_to_me") return comment.assigneeUserId === currentUserId;
    if (filter === "unresolved") return !comment.resolved;
    return true;
  });

  const replace = (updated: CanvasComment) => setComments((current) => current.map((comment) => comment.id === updated.id ? updated : comment));
  // 后端 reopen 会清空 resolved_by_user_id；本地状态同步清掉，避免旧解决人残留到下次 reload 之前。
  const setResolved = (commentId: string, resolved: boolean) => setComments((current) => current.map((comment) => comment.id === commentId
    ? { ...comment, resolved, ...(resolved ? {} : { resolvedByUserId: null, resolvedByName: null }) }
    : comment));
  const reportCount = (next: CanvasComment[]) => onCountChange?.(next.filter((comment) => !comment.parentId && !comment.resolved).length);

  const submit = async () => {
    if (!pendingAnchor || !draft.trim()) return;
    try {
      const created = await addCanvasComment(projectId, { nodeId: pendingAnchor.nodeId, canvasX: pendingAnchor.x, canvasY: pendingAnchor.y, body: draft.trim(), assigneeUserId: newAssignee });
      const next = [created, ...comments];
      setComments(next);
      setDraft("");
      setOpenId(null);
      onPendingConsumed();
      reportCount(next);
    } catch { reload(); }
  };

  const addReply = async (rootId: string, body: string) => {
    try {
      const created = await addCanvasComment(projectId, { body, parentId: rootId });
      setComments((current) => [...current, created]);
    } catch { reload(); }
  };

  const assign = async (rootId: string, assigneeUserId: string | null) => {
    try {
      replace(await assignCanvasComment(projectId, rootId, assigneeUserId));
    } catch { reload(); }
  };

  const resolve = async (rootId: string) => {
    try {
      await resolveCanvasComment(projectId, rootId);
      setResolved(rootId, true);
      reportCount(comments.map((comment) => comment.id === rootId ? { ...comment, resolved: true } : comment));
    } catch { reload(); }
  };

  const reopen = async (rootId: string) => {
    try {
      await reopenCanvasComment(projectId, rootId);
      setResolved(rootId, false);
      reportCount(comments.map((comment) => comment.id === rootId ? { ...comment, resolved: false } : comment));
    } catch { reload(); }
  };

  const newPinScreen = pendingAnchor ? { left: pendingAnchor.x * canvasZoom + canvasPan.x, top: pendingAnchor.y * canvasZoom + canvasPan.y } : null;

  return (
    <div className="pointer-events-none absolute inset-0 z-[65]" data-canvas-comments>
      {/* 筛选只在有评论或评论模式时出现，且放在顶栏下方，避免常驻遮挡项目标题。 */}
      {comments.length > 0 || commentMode ? (
      <div className="pointer-events-auto absolute left-3 top-16 rounded-lg border border-line bg-surface-popover/95 px-1.5 py-1 shadow-sm backdrop-blur-sm">
        <select
          aria-label="评论筛选"
          value={filter}
          onChange={(event) => setFilter(event.target.value as typeof filter)}
          className="rounded border border-line bg-surface-input px-1.5 py-0.5 text-[11px] text-ink"
          data-comment-filter
        >
          <option value="all">全部</option>
          <option value="assigned_to_me">指派给我</option>
          <option value="unresolved">未解决</option>
        </select>
      </div>
      ) : null}
      {visible.map((comment) => {
        const left = comment.canvasX * canvasZoom + canvasPan.x;
        const top = comment.canvasY * canvasZoom + canvasPan.y;
        const open = openId === comment.id;
        return (
          <div key={comment.id} className="pointer-events-auto absolute" style={{ left, top }}>
            <button
              type="button"
              onClick={() => setOpenId(open ? null : comment.id)}
              className={`grid size-6 place-items-center rounded-full border shadow transition ${comment.resolved ? "border-accent-success/60 bg-accent-success-tint text-accent-success" : "border-accent-warning/60 bg-accent-warning-tint text-accent-warning hover:scale-110"}`}
              aria-label={comment.resolved ? "已解决评论" : "评论"}
              data-comment-pin={comment.id}
            >
              <MessageSquare className="size-3" />
            </button>
            {open ? <CanvasCommentThread
              root={comment}
              replies={repliesByRoot.get(comment.id) ?? []}
              members={members}
              onReply={addReply}
              onAssign={assign}
              onResolve={resolve}
              onReopen={reopen}
            /> : null}
          </div>
        );
      })}
      {newPinScreen && openId === "__new__" ? (
        <div className="pointer-events-auto absolute" style={newPinScreen}>
          <div className="absolute left-7 top-0 w-56 rounded-lg border border-line bg-surface-popover/95 p-2 shadow-lg backdrop-blur-sm" data-comment-composer>
            <textarea
              name="canvas-comment-draft"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void submit(); } if (event.key === "Escape") { setOpenId(null); onPendingConsumed(); } }}
              placeholder="留下评论…（Enter 发送，Esc 取消）"
              autoFocus
              className="min-h-16 w-full resize-none rounded border border-line bg-surface-input px-2 py-1.5 text-[11px] text-ink outline-none placeholder:text-ink-floor focus-visible:ring-2 focus-visible:ring-line-strong"
            />
            <div className="mt-1 flex items-center gap-1 text-[11px] text-ink-muted">
              <label htmlFor="new-comment-assignee" className="shrink-0">指派给</label>
              <select
                id="new-comment-assignee"
                value={newAssignee ?? ""}
                onChange={(event) => setNewAssignee(event.target.value || null)}
                className="min-w-0 flex-1 rounded border border-line bg-surface-input px-1 py-0.5 text-[11px] text-ink"
                data-comment-new-assignee
              >
                <option value="">未指派</option>
                {members.map((member) => <option key={member.userId} value={member.userId}>{member.displayName || member.email}</option>)}
              </select>
            </div>
            <div className="mt-1 flex justify-end gap-1.5">
              <button type="button" onClick={() => { setOpenId(null); onPendingConsumed(); }} className="rounded px-2 py-0.5 text-[11px] text-ink-muted hover:bg-surface-hover">取消</button>
              <button type="button" onClick={() => void submit()} disabled={!draft.trim()} className="rounded bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground disabled:opacity-50">发送</button>
            </div>
          </div>
        </div>
      ) : null}
      {commentMode ? <div className="pointer-events-none absolute inset-0 cursor-crosshair" /> : null}
    </div>
  );
}

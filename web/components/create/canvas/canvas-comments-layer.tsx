"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, MessageSquare } from "lucide-react";
import { addCanvasComment, listCanvasComments, resolveCanvasComment, type CanvasComment } from "@/lib/zhiying/canvas-comments-api";

/**
 * 画布评论层（P2）：pin 浮层锚定画布坐标（screen = canvas*zoom+pan，与 presence 层同族），
 * 独立于 CanvasStage memo 边界。入口：顶栏 💬 切评论模式 → 点画布留评（锚定当时选中节点或坐标）。
 */
export function CanvasCommentsLayer({ projectId, commentMode, canvasZoom, canvasPan, pendingAnchor, onPendingConsumed, onCountChange }: {
  projectId: string;
  commentMode: boolean;
  canvasZoom: number;
  canvasPan: { x: number; y: number };
  /** 评论模式下点画布产生的锚点（画布坐标 + 可选节点），消费后置 null。 */
  pendingAnchor: { x: number; y: number; nodeId: string | null } | null;
  onPendingConsumed: () => void;
  onCountChange?: (unresolved: number) => void;
}) {
  const [comments, setComments] = useState<CanvasComment[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const reload = useCallback(() => {
    listCanvasComments(projectId).then((next) => {
      setComments(next);
      onCountChange?.(next.filter((c) => !c.resolved).length);
    }).catch(() => undefined);
  }, [projectId, onCountChange]);

  useEffect(() => { reload(); }, [reload]);
  // gen-done 式轻刷新：窗口聚焦时重拉（异步评论不做实时推送，轮询留后置）
  useEffect(() => {
    const onFocus = () => reload();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reload]);

  useEffect(() => {
    if (!pendingAnchor) return;
    setOpenId("__new__");
    setDraft("");
  }, [pendingAnchor]);

  const submit = async () => {
    if (!pendingAnchor || !draft.trim()) return;
    try {
      const created = await addCanvasComment(projectId, { nodeId: pendingAnchor.nodeId, canvasX: pendingAnchor.x, canvasY: pendingAnchor.y, body: draft.trim() });
      setComments((current) => [created, ...current]);
      setDraft("");
      setOpenId(null);
      onPendingConsumed();
      onCountChange?.(comments.filter((c) => !c.resolved).length + 1);
    } catch { /* 列表刷新兜底 */ }
  };

  const resolve = async (commentId: string) => {
    try {
      await resolveCanvasComment(projectId, commentId);
      setComments((current) => current.map((c) => c.id === commentId ? { ...c, resolved: true } : c));
      onCountChange?.(Math.max(0, comments.filter((c) => !c.resolved && c.id !== commentId).length));
    } catch { /* no-op */ }
  };

  const visible = comments;
  const newPinScreen = pendingAnchor ? { left: pendingAnchor.x * canvasZoom + canvasPan.x, top: pendingAnchor.y * canvasZoom + canvasPan.y } : null;

  return (
    <div className="pointer-events-none absolute inset-0 z-[65]" data-canvas-comments>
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
            {open ? (
              <div className="absolute left-7 top-0 w-56 rounded-lg border border-line-soft bg-surface-popover/97 p-2 shadow-lg">
                <p className="text-[10px] font-bold text-ink-muted">{comment.authorName} · {formatTime(comment.createdAt)}</p>
                <p className={`mt-1 text-[11px] leading-4 ${comment.resolved ? "text-ink-floor line-through" : "text-ink"}`}>{comment.body}</p>
                {comment.nodeId ? <p className="mt-1 truncate text-[9px] text-ink-floor">锚定节点 {comment.nodeId}</p> : null}
                {!comment.resolved ? (
                  <button type="button" onClick={() => void resolve(comment.id)} className="mt-1.5 flex items-center gap-1 text-[10px] text-accent-success hover:opacity-80" data-comment-resolve={comment.id}>
                    <Check className="size-3" /> 标记已解决
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
      {newPinScreen && openId === "__new__" ? (
        <div className="pointer-events-auto absolute" style={newPinScreen}>
          <div className="absolute left-7 top-0 w-56 rounded-lg border border-line-soft bg-surface-popover/97 p-2 shadow-lg" data-comment-composer>
            <textarea
              name="canvas-comment-draft"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(); } if (e.key === "Escape") { setOpenId(null); onPendingConsumed(); } }}
              placeholder="留下评论…（Enter 发送，Esc 取消）"
              autoFocus
              className="min-h-16 w-full resize-none rounded bg-surface-input px-2 py-1.5 text-[11px] text-ink outline-none placeholder:text-ink-floor focus-visible:ring-2 focus-visible:ring-line-strong"
            />
            <div className="mt-1 flex justify-end gap-1.5">
              <button type="button" onClick={() => { setOpenId(null); onPendingConsumed(); }} className="rounded px-2 py-0.5 text-[10px] text-ink-muted hover:bg-surface-hover">取消</button>
              <button type="button" onClick={() => void submit()} disabled={!draft.trim()} className="rounded bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground disabled:opacity-50">发送</button>
            </div>
          </div>
        </div>
      ) : null}
      {commentMode ? <div className="pointer-events-none absolute inset-0 cursor-crosshair" /> : null}
    </div>
  );
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

"use client";

import { useEffect, useState } from "react";
import { History as HistoryIcon, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { listWorkspaceHistory, loadHistorySnapshot, type HistoryEntry, type HistorySnapshot, type HistorySnapshotNode } from "@/lib/zhiying/workspace-history-api";
import { isRestorableHistoryNode } from "./canvas-history-restore";
import { ProjectActivityPanel } from "./project-activity-panel";

/** 版本历史（P2）：op_log 时间点浏览 + 快照预览（只读——「恢复」后置，走协作 op 通道）。 */
export function WorkspaceHistoryDialog({ projectId, open, onOpenChange, onRestoreNode }: {
  projectId: string;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  /** G4「回画布」：把快照节点克隆回当前画布；未提供（只读模式）时不渲染入口。 */
  onRestoreNode?: (node: HistorySnapshotNode) => void;
}) {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [snapshot, setSnapshot] = useState<HistorySnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [tab, setTab] = useState<"snapshots" | "activity">("snapshots");

  useEffect(() => {
    if (!open) return;
    setTab("snapshots");
    setEntries(null);
    setSnapshot(null);
    listWorkspaceHistory(projectId).then(setEntries).catch(() => setEntries([]));
  }, [open, projectId]);

  const preview = async (seq: number) => {
    setLoadingSnapshot(true);
    setSnapshot(null);
    try {
      setSnapshot(await loadHistorySnapshot(projectId, seq));
    } catch {
      setSnapshot(null);
    } finally {
      setLoadingSnapshot(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-1.5 text-sm"><HistoryIcon className="size-4" /> 版本历史</DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-1" role="tablist" aria-label="版本历史视图">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "snapshots"}
            data-activity-tab="snapshots"
            onClick={() => setTab("snapshots")}
            className={tabClass(tab === "snapshots")}
          >
            版本快照
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "activity"}
            data-activity-tab="activity"
            onClick={() => setTab("activity")}
            className={tabClass(tab === "activity")}
          >
            项目动态
          </button>
        </div>
        {tab === "activity" ? (
          <ProjectActivityPanel projectId={projectId} />
        ) : (
          <>
            <div className="flex min-h-0 gap-3" data-workspace-history>
              <ScrollArea className="h-80 w-52 shrink-0 border-r border-line-soft pr-2">
                {entries === null ? (
                  <p className="flex items-center gap-1.5 px-1 py-2 text-[11px] text-ink-floor"><Loader2 className="size-3 animate-spin" /> 加载中…</p>
                ) : entries.length === 0 ? (
                  <p className="px-1 py-2 text-[11px] text-ink-floor">暂无历史（项目还没有协作编辑记录）</p>
                ) : (
                  entries.map((entry) => (
                    <button
                      key={entry.seq}
                      type="button"
                      onClick={() => void preview(entry.seq)}
                      className={`flex w-full flex-col items-start gap-0.5 rounded px-1.5 py-1.5 text-left transition hover:bg-surface-hover ${snapshot?.seq === entry.seq ? "bg-surface-hover" : ""}`}
                      data-history-seq={entry.seq}
                    >
                      <span className="text-[11px] font-semibold text-ink">#{entry.seq} {entry.summary || "编辑"}</span>
                      <span className="truncate text-[11px] text-ink-floor">{entry.actorId.slice(0, 12)}</span>
                    </button>
                  ))
                )}
              </ScrollArea>
              <div className="min-w-0 flex-1">
                {loadingSnapshot ? (
                  <p className="flex items-center gap-1.5 px-1 py-2 text-[11px] text-ink-floor"><Loader2 className="size-3 animate-spin" /> 重建快照…</p>
                ) : snapshot === null ? (
                  <p className="px-1 py-2 text-[11px] text-ink-floor">点击左侧任意时间点查看当时的画布快照</p>
                ) : (
                  <ScrollArea className="h-80">
                    <p className="mb-2 text-[11px] font-bold text-ink">#{snapshot.seq} · {snapshot.nodeCount} 个节点 · {snapshot.workflow?.title ?? ""}</p>
                    <ul className="flex flex-col gap-0.5">
                      {(snapshot.workflow?.nodes ?? []).map((node) => (
                        <li key={node.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-[11px] hover:bg-surface-hover/50">
                          <span className="shrink-0 rounded bg-surface-hover px-1 py-0.5 text-[11px] text-ink-muted">{node.kind}</span>
                          <span className="min-w-0 flex-1 truncate text-ink-soft">{node.title}</span>
                          {onRestoreNode ? (
                            <button
                              type="button"
                              disabled={!isRestorableHistoryNode(node)}
                              onClick={() => onRestoreNode(node)}
                              className="shrink-0 rounded border border-line px-1.5 py-0.5 text-[11px] text-ink-muted transition hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              回画布
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </ScrollArea>
                )}
              </div>
            </div>
            <p className="text-[11px] text-ink-floor">快照由操作日志重建（append-only，不删历史）。「回画布」把该时刻的节点副本插入当前画布，不覆盖现有内容。</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function tabClass(active: boolean) {
  return active
    ? "rounded border border-line-strong bg-surface-hover px-2 py-0.5 text-[11px] text-ink transition"
    : "rounded border border-line-soft px-2 py-0.5 text-[11px] text-ink-muted transition hover:bg-surface-hover hover:text-ink";
}

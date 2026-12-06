"use client";

import { useCallback, useEffect, useState } from "react";
import { Brain, Search, Trash2 } from "lucide-react";

import { useCollabRole } from "@/components/create/hooks/use-collab-role";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  PROJECT_MEMORY_KINDS, PROJECT_MEMORY_KIND_LABELS,
  clearProjectMemories, deleteProjectMemory, loadProjectMemories, loadProjectMemoryEnabled,
  updateProjectMemoryEnabled,
  type ProjectMemoryItem, type ProjectMemoryKind,
} from "@/lib/zhiying/project-memory-api";

/**
 * Y3-PR3 / G6 项目设置 →「Agent 记忆」区块（设计 §4.5）。
 *
 * 入口挂在画布顶栏（项目级管理面在画布内），点击开一个 Dialog：
 * 开关（owner）、类别筛选 + 搜索（成员）、单条删除（editor 起）、清空（owner，需二次确认）。
 * 权限只在 UI 上做「能不能点」，服务端仍按 ProjectAccessGuard 判定（403/404 会显示为提示）。
 */
export function AgentMemorySection({ projectId }: { projectId: string }) {
  const { role } = useCollabRole(projectId);
  const isOwner = role === "owner";
  const canDelete = role === "owner" || role === "editor";

  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [items, setItems] = useState<ProjectMemoryItem[] | null>(null);
  const [kind, setKind] = useState<ProjectMemoryKind | "">("");
  const [searchText, setSearchText] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      const list = await loadProjectMemories(projectId, { kind: kind || null, query: appliedQuery });
      setItems(list.items);
    } catch (error) {
      setItems(null);
      setNotice(error instanceof Error ? error.message : "记忆列表加载失败");
    }
  }, [projectId, kind, appliedQuery]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    loadProjectMemoryEnabled(projectId)
      .then((value) => { if (!cancelled) setEnabled(value); })
      .catch(() => { if (!cancelled) setNotice("记忆开关读取失败"); });
    return () => { cancelled = true; };
  }, [open, projectId]);

  useEffect(() => {
    if (!open) return;
    void reload();
  }, [open, reload]);

  const toggle = async (next: boolean) => {
    setBusy(true);
    try {
      setEnabled(await updateProjectMemoryEnabled(projectId, next));
      setNotice(next ? "已开启项目记忆：之后的成功回合会自动沉淀" : "已关闭项目记忆：不再抽取，已有记忆保留但不可检索");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "开关更新失败");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (memoryId: string) => {
    try {
      await deleteProjectMemory(projectId, memoryId);
      setItems((current) => (current ?? []).filter((item) => item.id !== memoryId));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "删除失败");
    }
  };

  const clear = async () => {
    setBusy(true);
    try {
      const removed = await clearProjectMemories(projectId);
      setItems([]);
      setConfirmClear(false);
      setNotice(`已清空本项目的 ${removed} 条记忆`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "清空失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="hidden h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink xl:flex"
        aria-label="Agent 记忆"
        title="Agent 记忆"
        data-agent-memory-entry
        onClick={() => { setNotice(null); setOpen(true); }}
      >
        <Brain className="size-4" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Agent 记忆</DialogTitle>
            <DialogDescription>
              成功回合结束后自动沉淀的项目级设定，跨会话可检索（memory_search）。删除立即失效，30 天后物理清理。
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-between rounded-lg border border-line-soft bg-surface-hover/40 px-3 py-2">
            <span className="text-xs font-semibold text-ink">开启项目记忆</span>
            <Switch
              aria-label="开启项目记忆"
              checked={enabled}
              disabled={busy || !isOwner}
              onCheckedChange={(checked) => void toggle(checked === true)}
            />
          </div>
          {!isOwner ? <p className="text-[11px] text-ink-floor">只有项目所有者可以修改开关和清空记忆。</p> : null}

          <div className="flex items-center gap-2">
            <select
              aria-label="记忆类别"
              value={kind}
              onChange={(event) => setKind(event.target.value as ProjectMemoryKind | "")}
              className="h-8 rounded-md border border-line bg-surface-input px-2 text-xs text-ink outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
            >
              <option value="">全部类别</option>
              {PROJECT_MEMORY_KINDS.map((value) => (
                <option key={value} value={value}>{PROJECT_MEMORY_KIND_LABELS[value]}</option>
              ))}
            </select>
            <input
              aria-label="搜索记忆"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") setAppliedQuery(searchText.trim()); }}
              placeholder="搜索记忆（按相似度排序）"
              className="h-8 min-w-0 flex-1 rounded-md border border-line bg-surface-input px-2 text-xs text-ink outline-none placeholder:text-ink-floor focus-visible:ring-2 focus-visible:ring-line-strong"
            />
            <Button type="button" size="sm" variant="secondary" className="h-8 gap-1 px-2 text-[11px]"
              aria-label="搜索" onClick={() => setAppliedQuery(searchText.trim())}>
              <Search className="size-3" /> 搜索
            </Button>
          </div>

          {items === null ? (
            <p className="px-1 text-[11px] text-ink-floor" data-agent-memory-state>记忆列表加载中或无权查看</p>
          ) : items.length === 0 ? (
            <p className="px-1 text-[11px] text-ink-floor" data-agent-memory-state>本项目还没有沉淀记忆</p>
          ) : (
            <ul className="max-h-72 overflow-y-auto" data-agent-memory-list>
              {items.map((item) => (
                <li key={item.id} className="flex items-start gap-2 border-b border-line-soft px-1 py-2 last:border-0">
                  <span className="mt-0.5 shrink-0 rounded bg-ink/10 px-1.5 py-0.5 text-[11px] font-bold text-ink">
                    {PROJECT_MEMORY_KIND_LABELS[item.kind] ?? item.kind}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-ink">{item.text}</span>
                    <span className="mt-0.5 block text-[11px] text-ink-floor">
                      {item.updatedAt ? new Date(item.updatedAt).toLocaleDateString() : ""}
                      {typeof item.score === "number" ? ` · 相似度 ${item.score.toFixed(2)}` : ""}
                    </span>
                  </span>
                  {canDelete ? (
                    <button type="button" aria-label={`删除记忆 ${item.text.slice(0, 12)}`}
                      className="shrink-0 rounded p-1 text-ink-muted hover:text-accent-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
                      onClick={() => void remove(item.id)}>
                      <Trash2 className="size-3.5" />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-line-soft pt-2">
            <span role="status" className="text-[11px] text-ink-muted" data-agent-memory-notice>{notice ?? ""}</span>
            {isOwner ? (
              confirmClear ? (
                <span className="flex shrink-0 items-center gap-1">
                  <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-[11px]"
                    onClick={() => setConfirmClear(false)}>取消</Button>
                  <Button type="button" size="sm" className="h-7 px-2 text-[11px]" data-agent-memory-clear-confirm
                    disabled={busy} onClick={() => void clear()}>确认清空</Button>
                </span>
              ) : (
                <Button type="button" size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-[11px]"
                  data-agent-memory-clear onClick={() => setConfirmClear(true)}>清空本项目记忆</Button>
              )
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

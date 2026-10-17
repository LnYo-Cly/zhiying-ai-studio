"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertCircle, LoaderCircle, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { listAgentEvidence, type AgentEvidenceItem } from "@/lib/zhiying/admin/agent-evidence";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";

const PAGE_SIZE = 20;
const KIND_OPTIONS = ["episode_review", "season_review"] as const;

function pretty(value: string | null) {
  if (!value) return "—";
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

export default function AdminAgentEvidencePage() {
  const [rows, setRows] = useState<AgentEvidenceItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [taskInput, setTaskInput] = useState("");
  const [taskId, setTaskId] = useState("");
  const [kind, setKind] = useState("");
  const [selected, setSelected] = useState<AgentEvidenceItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listAgentEvidence({
        page,
        pageSize: PAGE_SIZE,
        taskId: taskId || undefined,
        kind: kind || undefined,
      });
      setRows(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载执行证据失败");
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, taskId, kind]);

  useEffect(() => {
    void load();
  }, [load]);

  function resetPage(next: () => void) {
    setPage(1);
    next();
  }

  const columns: ColumnDef<AgentEvidenceItem>[] = useMemo(
    () => [
      {
        id: "time",
        header: "时间",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {row.original.createdAtEpochMs
              ? new Date(row.original.createdAtEpochMs).toLocaleString("zh-CN")
              : "—"}
          </span>
        ),
      },
      {
        accessorKey: "taskId",
        header: "任务",
        cell: ({ row }) => (
          <div className="min-w-0 max-w-[260px]">
            <div className="truncate font-mono text-xs">{row.original.taskId ?? "—"}</div>
            <div className="truncate font-mono text-[10px] text-muted-foreground">
              {row.original.executionId ?? "host-driven"}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "kind",
        header: "类型",
        cell: ({ row }) => <Badge variant="outline">{row.original.kind}</Badge>,
      },
      {
        accessorKey: "actorId",
        header: "Actor",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.actorKind ?? "—"}/{row.original.actorId ?? "—"}
          </span>
        ),
      },
      {
        id: "summary",
        header: "摘要",
        cell: ({ row }) => (
          <span className="block max-w-[320px] truncate font-mono text-[10px] text-muted-foreground">
            {row.original.summary ?? "—"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "操作",
        cell: ({ row }) => (
          <div className="flex justify-end">
            <Button type="button" size="xs" variant="ghost" onClick={() => setSelected(row.original)}>
              查看
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="执行证据"
        description="harness 持久证据（任务验收/终态证据）。长流程审计走此页 + Agent Trace + 审计日志；请求日志是内存缓冲，仅供实时排障。"
      >
        <Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => void load()}>
          {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          刷新
        </Button>
      </AdminPageHeader>
      {error ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
      <div className="mt-3">
        <DataTable
          columns={columns}
          data={rows}
          loading={loading}
          showSearch={false}
          emptyMessage="暂无执行证据（任务验收/终态时自动写入）。"
          pageSize={PAGE_SIZE}
          manual
          page={page}
          pageCount={Math.max(1, Math.ceil(total / PAGE_SIZE))}
          total={total}
          onPageChange={(next) => setPage(next)}
          toolbarLeft={
            <div className="flex flex-wrap items-center gap-2">
              <form
                className="flex items-center gap-1.5"
                onSubmit={(event) => {
                  event.preventDefault();
                  resetPage(() => setTaskId(taskInput.trim()));
                }}
              >
                <Input
                  value={taskInput}
                  onChange={(event) => setTaskInput(event.target.value)}
                  placeholder="任务 ID 片段（ep:项目:集 / serial:项目）…"
                  className="h-8 w-[260px] text-xs"
                />
                <Button type="submit" size="xs" variant="outline">
                  筛选
                </Button>
              </form>
              <Button
                type="button"
                size="xs"
                variant={kind === "" ? "secondary" : "outline"}
                onClick={() => resetPage(() => setKind(""))}
              >
                全部类型
              </Button>
              {KIND_OPTIONS.map((option) => (
                <Button
                  key={option}
                  type="button"
                  size="xs"
                  variant={kind === option ? "secondary" : "outline"}
                  onClick={() => resetPage(() => setKind(option))}
                >
                  {option}
                </Button>
              ))}
            </div>
          }
        />
      </div>

      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm">{selected?.evidenceId ?? "证据详情"}</DialogTitle>
          </DialogHeader>
          {selected ? (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                <span className="text-muted-foreground">任务</span>
                <span className="font-mono">{selected.taskId ?? "—"}</span>
                <span className="text-muted-foreground">执行</span>
                <span className="font-mono">{selected.executionId ?? "host-driven"}</span>
                <span className="text-muted-foreground">类型</span>
                <span>{selected.kind}</span>
                <span className="text-muted-foreground">Actor</span>
                <span>
                  {selected.actorKind ?? "—"}/{selected.actorId ?? "—"}
                </span>
                <span className="text-muted-foreground">时间</span>
                <span>
                  {selected.createdAtEpochMs
                    ? new Date(selected.createdAtEpochMs).toLocaleString("zh-CN")
                    : "—"}
                </span>
              </div>
              <div>
                <div className="mb-1 font-medium text-muted-foreground">Evidence</div>
                <Textarea
                  readOnly
                  value={pretty(selected.summary)}
                  className="min-h-[240px] font-mono text-[11px]"
                />
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

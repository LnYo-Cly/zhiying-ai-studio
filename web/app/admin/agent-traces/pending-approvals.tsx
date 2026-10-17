"use client";

// 跨用户待审批队列（P2）：所有用户挂起的 APPROVAL wait。动作仍在所有者侧
// （Studio 会话里批准/拒绝），admin 只负责看见与路由，不代替用户决策。

import { useCallback, useEffect, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { LoaderCircle, RefreshCw } from "lucide-react";

import {
  listAgentPendingApprovals,
  type AgentPendingApproval,
  type AgentPendingApprovalPage,
} from "@/lib/zhiying/admin/agent-approval";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "../_components/data-table";

const COLUMNS: ColumnDef<AgentPendingApproval>[] = [
  {
    accessorKey: "startedAt",
    header: "挂起时间",
    cell: ({ row }) => (
      <span className="whitespace-nowrap text-xs text-muted-foreground">
        {row.original.startedAt ? new Date(row.original.startedAt).toLocaleString("zh-CN") : "—"}
      </span>
    ),
  },
  {
    accessorKey: "toolName",
    header: "待审批工具",
    cell: ({ row }) => (
      <Badge variant="outline" className="font-mono text-[10px]">{row.original.toolName ?? "—"}</Badge>
    ),
  },
  {
    accessorKey: "userId",
    header: "用户",
    cell: ({ row }) => <span className="font-mono text-xs">{row.original.userId}</span>,
  },
  {
    accessorKey: "sessionId",
    header: "会话 / 运行",
    cell: ({ row }) => (
      <div className="min-w-0 max-w-[260px] font-mono text-[10px] text-muted-foreground">
        <div className="truncate">{row.original.sessionId}</div>
        <div className="truncate">{row.original.runId}</div>
      </div>
    ),
  },
  {
    accessorKey: "waitId",
    header: "wait",
    cell: ({ row }) => (
      <span className="font-mono text-[10px] text-muted-foreground">{row.original.waitId ?? "—"}</span>
    ),
  },
];

/** Compact OPEN-approval queue; hidden entirely when the queue is empty. */
export function PendingApprovals() {
  const [data, setData] = useState<AgentPendingApprovalPage | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (nextPage: number, size: number) => {
    setLoading(true);
    setError(null);
    try {
      setData(await listAgentPendingApprovals({ page: nextPage, pageSize: size }));
      setPage(nextPage);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载待审批队列失败。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(1, pageSize);
  }, [load, pageSize]);

  const total = data?.total ?? 0;
  if (!loading && !error && total === 0) return null;

  return (
    <div className="mb-4 rounded-md border border-border">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium">待审批队列（跨用户）</span>
          <Badge variant={total > 0 ? "secondary" : "outline"} className="text-[10px]">
            {total} 条挂起
          </Badge>
        </div>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled={loading}
          onClick={() => void load(page, pageSize)}
        >
          {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          刷新
        </Button>
      </div>
      <DataTable
        columns={COLUMNS}
        data={data?.items ?? []}
        manual
        page={page}
        pageCount={Math.max(1, Math.ceil(total / pageSize))}
        total={total}
        pageSize={pageSize}
        onPageChange={(p, s) => {
          if (s !== pageSize) setPageSize(s);
          void load(p, s);
        }}
        loading={loading && !data}
        showSearch={false}
        emptyMessage="当前没有挂起的审批。"
        error={error && !data ? { message: error } : null}
        onRetry={() => void load(page, pageSize)}
      />
    </div>
  );
}

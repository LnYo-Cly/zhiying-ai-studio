"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertCircle, LoaderCircle, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  cancelGenerationTask,
  listGenerationTasks,
  type GenerationTaskRow,
} from "@/lib/zhiying/admin/ops-monitor";
import { DataTable } from "../_components/data-table";

const STATUS_VARIANT: Record<string, "outline" | "secondary" | "destructive" | "default"> = {
  queued: "outline",
  submitted: "secondary",
  running: "secondary",
  succeeded: "default",
  failed: "destructive",
  cancelled: "outline",
};

const STATUS_TABS = [
  { value: "all", label: "全部" },
  { value: "active", label: "进行中" },
  { value: "succeeded", label: "成功" },
  { value: "failed", label: "失败" },
  { value: "cancelled", label: "已取消" },
] as const;

const ACTIVE = new Set(["queued", "submitted", "running"]);

export default function AdminGenerationTasksPage() {
  const [rows, setRows] = useState<GenerationTaskRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusTab, setStatusTab] = useState<(typeof STATUS_TABS)[number]["value"]>("all");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await listGenerationTasks(100));
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载生成任务失败");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function cancel(taskId: string) {
    setBusyId(taskId);
    try {
      await cancelGenerationTask(taskId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "取消失败");
    } finally {
      setBusyId(null);
    }
  }

  const filtered = useMemo(() => {
    if (statusTab === "all") return rows;
    if (statusTab === "active") return rows.filter((row) => ACTIVE.has(row.status));
    return rows.filter((row) => row.status === statusTab);
  }, [rows, statusTab]);

  const columns: ColumnDef<GenerationTaskRow>[] = [
    {
      accessorKey: "createdAt",
      header: "创建时间",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {new Date(row.original.createdAt).toLocaleString("zh-CN")}
        </span>
      ),
    },
    {
      accessorKey: "taskId",
      header: "任务",
      cell: ({ row }) => (
        <div className="min-w-0 max-w-[220px]">
          <div className="truncate font-mono text-[11px]">{row.original.taskId}</div>
          <div className="truncate text-xs text-muted-foreground">{row.original.projectId}</div>
        </div>
      ),
    },
    { accessorKey: "model", header: "模型" },
    {
      accessorKey: "status",
      header: "状态",
      cell: ({ row }) => (
        <Badge variant={STATUS_VARIANT[row.original.status] ?? "outline"}>{row.original.status}</Badge>
      ),
    },
    {
      accessorKey: "candidateCount",
      header: "候选",
      cell: ({ row }) => <span className="tabular-nums">{row.original.candidateCount}</span>,
    },
    {
      id: "error",
      header: "错误",
      cell: ({ row }) =>
        row.original.error?.message ? (
          <span className="max-w-[180px] truncate text-xs text-destructive" title={row.original.error.message}>
            {row.original.error.message}
          </span>
        ) : (
          "—"
        ),
    },
    {
      id: "actions",
      header: "操作",
      cell: ({ row }) => {
        const active = ACTIVE.has(row.original.status);
        if (!active) return <span className="text-xs text-muted-foreground">—</span>;
        return (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8"
            disabled={busyId === row.original.taskId}
            onClick={() => void cancel(row.original.taskId)}
          >
            {busyId === row.original.taskId ? <LoaderCircle className="animate-spin" /> : null}
            取消
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          全局生成任务（generation_task）。可取消排队/进行中任务；已完成与失败仅只读。
        </p>
        <Button type="button" size="sm" variant="outline" className="gap-1.5" disabled={loading} onClick={() => void load()}>
          {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          刷新
        </Button>
      </div>
      <Tabs value={statusTab} onValueChange={(value) => setStatusTab(value as typeof statusTab)}>
        <TabsList className="h-8">
          {STATUS_TABS.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value} className="text-xs">
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {error ? (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
      <DataTable
        columns={columns}
        data={filtered}
        loading={loading}
        showSearch
        searchPlaceholder="按任务 ID / 项目 / 模型筛选…"
        emptyMessage="暂无生成任务。"
        pageSize={20}
      />
    </div>
  );
}

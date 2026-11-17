"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertCircle, LoaderCircle, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  cancelGenerationTask,
  listDeadLetters,
  listGenerationTasks,
  replayGenerationTask,
  type GenerationTaskRow,
} from "@/lib/zhiying/admin/ops-monitor";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";
import { TaskExpandedDetail } from "./task-expanded-detail";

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

const ORIGIN_OPTIONS = [
  { value: "all", label: "全部来源" },
  { value: "agent", label: "Agent" },
  { value: "replay", label: "重放" },
  { value: "api", label: "API" },
];

const ACTIVE = new Set(["queued", "submitted", "running"]);
const PAGE_SIZE = 20;

export default function AdminGenerationTasksPage() {
  const [view, setView] = useState<"tasks" | "dead">("tasks");
  const [rows, setRows] = useState<GenerationTaskRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusTab, setStatusTab] = useState<(typeof STATUS_TABS)[number]["value"]>("all");
  const [origin, setOrigin] = useState("all");
  const [projectInput, setProjectInput] = useState("");
  const [projectId, setProjectId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (view === "dead") {
        setRows(await listDeadLetters(100));
        setTotal(0);
      } else {
        const result = await listGenerationTasks({
          limit: PAGE_SIZE,
          offset: (page - 1) * PAGE_SIZE,
          projectId: projectId || undefined,
          status: statusTab === "all" ? undefined : statusTab,
          origin: origin === "all" ? undefined : origin,
        });
        setRows(result.items);
        setTotal(result.total);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载生成任务失败");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [view, page, projectId, statusTab, origin]);

  useEffect(() => {
    void load();
  }, [load]);

  function resetPage(next: () => void) {
    setPage(1);
    next();
  }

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

  async function replay(taskId: string) {
    setBusyId(taskId);
    try {
      await replayGenerationTask(taskId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "重放失败");
    } finally {
      setBusyId(null);
    }
  }

  const columns: ColumnDef<GenerationTaskRow>[] = useMemo(
    () => [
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
            <div className="truncate font-mono text-xs">{row.original.taskId}</div>
            <div className="truncate text-xs text-muted-foreground">{row.original.projectId}</div>
            {row.original.intentKey ? (
              <div className="truncate font-mono text-[10px] text-muted-foreground">{row.original.intentKey}</div>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: "origin",
        header: "来源",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">{row.original.origin ?? "—"}</span>
        ),
      },
      { accessorKey: "model", header: "模型" },
      {
        id: "promptSummary",
        header: "提示词",
        cell: ({ row }) =>
          row.original.promptSummary ? (
            <span
              className="block max-w-[220px] truncate text-xs text-muted-foreground"
              title={row.original.promptSummary}
            >
              {row.original.promptSummary}
            </span>
          ) : (
            "—"
          ),
      },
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
          const busy = busyId === row.original.taskId;
          const spinner = busy ? <LoaderCircle className="size-3.5 animate-spin" /> : null;
          if (view === "dead") {
            return (
              <div className="flex justify-end opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
                <Button type="button" size="xs" variant="ghost" disabled={busy} onClick={() => void replay(row.original.taskId)}>
                  {spinner}
                  重放
                </Button>
              </div>
            );
          }
          if (!ACTIVE.has(row.original.status)) return <span className="text-xs text-muted-foreground">—</span>;
          return (
            <div className="flex justify-end opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
              <Button type="button" size="xs" variant="ghost" disabled={busy} onClick={() => void cancel(row.original.taskId)}>
                {spinner}
                取消
              </Button>
            </div>
          );
        },
      },
    ],
    [busyId, view],
  );

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="生成任务"
        description="全局生成任务（generation_task）。可取消排队/进行中任务；死信可重放，已完成与失败仅只读。"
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
          showSearch={view === "dead"}
          searchPlaceholder="按任务 ID / 项目 / 模型筛选…"
          emptyMessage={view === "dead" ? "暂无死信。" : "暂无生成任务。"}
          pageSize={PAGE_SIZE}
          manual={view === "tasks"}
          page={page}
          pageCount={Math.max(1, Math.ceil(total / PAGE_SIZE))}
          total={total}
          onPageChange={(next) => setPage(next)}
          renderExpanded={(row) => <TaskExpandedDetail task={row} />}
          toolbarLeft={
            <div className="flex flex-wrap items-center gap-2">
              <Tabs value={view} onValueChange={(value) => resetPage(() => setView(value as typeof view))}>
                <TabsList>
                  <TabsTrigger value="tasks" className="text-xs">任务</TabsTrigger>
                  <TabsTrigger value="dead" className="text-xs">死信</TabsTrigger>
                </TabsList>
              </Tabs>
              {view === "tasks" ? (
                <>
                  <Tabs value={statusTab} onValueChange={(value) => resetPage(() => setStatusTab(value as typeof statusTab))}>
                    <TabsList>
                      {STATUS_TABS.map((tab) => (
                        <TabsTrigger key={tab.value} value={tab.value} className="text-xs">
                          {tab.label}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
                  <Select value={origin} onValueChange={(value) => resetPage(() => setOrigin(value ?? "all"))}>
                    <SelectTrigger className="h-8 w-[110px] text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ORIGIN_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <form
                    className="flex items-center gap-1.5"
                    onSubmit={(event) => {
                      event.preventDefault();
                      resetPage(() => setProjectId(projectInput.trim()));
                    }}
                  >
                    <Input
                      value={projectInput}
                      onChange={(event) => setProjectInput(event.target.value)}
                      placeholder="项目 ID…"
                      className="h-8 w-[160px] text-xs"
                    />
                    <Button type="submit" size="xs" variant="outline">筛选</Button>
                  </form>
                </>
              ) : null}
            </div>
          }
        />
        <p className="mt-3 text-xs text-muted-foreground">
          转写（transcription）为同步链路：POST /assets/&#123;id&#125;/transcription 直写 asset_transcript，
          不产生任务行；其供应商调用在 ASR 走 ProviderResolver（task_032ee81c）后按
          operation=transcribe 落 provider_call_log，观测入口见「用量监控 → 供应商调用」。
        </p>
      </div>
    </div>
  );
}

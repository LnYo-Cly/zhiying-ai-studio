"use client";

import { useCallback, useEffect, useState } from "react";
import { LoaderCircle, Search } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import {
  getAgentTraceSummary,
  listAgentTraces,
  type AgentTraceListItem,
  type AgentTracePage,
  type AgentTraceSummary,
} from "@/lib/zhiying/admin/agent-trace";
import { Badge } from "@/components/ui/badge";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDurationMs } from "@/lib/zhiying/admin/format-duration";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";
import { ApprovalsView } from "./approvals-view";
import { TraceDetailSheet } from "./trace-detail";

// 时间窗快捷段；"all" 不带 from（后端查全部）。
const RANGES = [
  { value: "1h", label: "近 1 小时", ms: 3600_000 },
  { value: "24h", label: "近 24 小时", ms: 86_400_000 },
  { value: "7d", label: "近 7 天", ms: 604_800_000 },
  { value: "all", label: "全部", ms: 0 },
] as const;

const STATUSES = [
  { value: "", label: "全部" },
  { value: "OK", label: "OK" },
  { value: "ERROR", label: "ERROR" },
  { value: "WAITING_USER", label: "等待用户" },
  { value: "WAITING_APPROVAL", label: "等待审批" },
  { value: "WAITING_ASYNC", label: "生成中" },
  { value: "CANCELED", label: "已取消" },
] as const;

function statusVariant(status: string): "secondary" | "destructive" | "outline" {
  if (status === "ERROR") return "destructive";
  if (status === "OK") return "secondary";
  return "outline";
}

function statusLabel(status: string): string {
  if (status === "WAITING_USER") return "等待用户";
  if (status === "WAITING_APPROVAL") return "等待审批";
  if (status === "WAITING_ASYNC") return "生成中";
  if (status === "CANCELED") return "已取消";
  return status || "—";
}

function SummaryRow({ summary }: { summary: AgentTraceSummary | null }) {
  if (!summary || !summary.traces) return null;
  const items = [
    { label: "traces", value: String(summary.traces) },
    { label: "错误率", value: `${(summary.errorRate * 100).toFixed(1)}%` },
    { label: "p95 时延", value: formatDurationMs(summary.p95DurationMs) },
    {
      label: "tokens",
      value: `${summary.totalPromptTokens ?? 0} / ${summary.totalCompletionTokens ?? 0}`,
    },
    {
      label: "成本",
      value: summary.totalCost === null ? "—" : `${summary.totalCost} ${summary.currency ?? ""}`.trim(),
    },
  ];
  return (
    <div className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-xs">
      {items.map((item) => (
        <span key={item.label} className="text-muted-foreground">
          {item.label} <span className="font-mono tabular-nums text-foreground">{item.value}</span>
        </span>
      ))}
    </div>
  );
}

export default function AdminAgentTracesPage() {
  // 页内视图：trace 列表 | 审批决议历史（同一观测域，共享本页筛选习惯）。
  const [view, setView] = useState<"traces" | "approvals">("traces");
  const [range, setRange] = useState<(typeof RANGES)[number]["value"]>("24h");
  const [status, setStatus] = useState("");
  const [errorOnly, setErrorOnly] = useState(false);
  const [userId, setUserId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [data, setData] = useState<AgentTracePage | null>(null);
  const [summary, setSummary] = useState<AgentTraceSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AgentTraceListItem | null>(null);

  const load = useCallback(
    async (nextPage: number, size: number) => {
      setLoading(true);
      setError(null);
      const ms = RANGES.find((r) => r.value === range)?.ms ?? 0;
      const from = ms ? new Date(Date.now() - ms).toISOString() : undefined;
      try {
        const [result, sum] = await Promise.all([
          listAgentTraces({
            userId: userId.trim() || undefined,
            sessionId: sessionId.trim() || undefined,
            status: status || undefined,
            errorOnly,
            from,
            page: nextPage,
            pageSize: size,
          }),
          getAgentTraceSummary(from),
        ]);
        setData(result);
        setPage(result.page);
        setSummary(sum);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "加载 agent traces 失败。");
      } finally {
        setLoading(false);
      }
    },
    [range, status, errorOnly, userId, sessionId],
  );

  // 时间窗 / 状态 tab 变化即重查第一页；文本筛选走搜索按钮（不随输入逐键请求）。
  useEffect(() => {
    void load(1, pageSize);
  }, [range, status, errorOnly, pageSize]);

  const columns: ColumnDef<AgentTraceListItem>[] = [
    {
      accessorKey: "startedAt",
      header: "时间",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground">
          {row.original.startedAt ? new Date(row.original.startedAt).toLocaleString("zh-CN") : "—"}
        </span>
      ),
    },
    {
      accessorKey: "userId",
      header: "用户",
      cell: ({ row }) => (
        <span className="font-mono text-xs text-muted-foreground">{row.original.userId || "—"}</span>
      ),
    },
    {
      accessorKey: "name",
      header: "Trace",
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.name}</span>,
    },
    {
      accessorKey: "status",
      header: "状态",
      cell: ({ row }) => (
        <Badge variant={statusVariant(row.original.status)}>{statusLabel(row.original.status)}</Badge>
      ),
    },
    {
      accessorKey: "durationMs",
      header: "耗时",
      cell: ({ row }) => (
        <span className="whitespace-nowrap tabular-nums text-muted-foreground">
          {formatDurationMs(row.original.durationMs)}
        </span>
      ),
    },
    {
      accessorKey: "spanCount",
      header: "Spans",
      cell: ({ row }) => (
        <span className="tabular-nums text-muted-foreground">{row.original.spanCount ?? "—"}</span>
      ),
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <div className="flex justify-end opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setSelected(row.original)}
          >
            详情
          </Button>
        </div>
      ),
    },
  ];

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;
  const hasFilter = !!userId || !!sessionId || !!status || errorOnly || range !== "24h";

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="Agent Trace"
        description="agent_trace_span 落库视图（ai4j TraceSpan，已脱敏）：筛选 → trace 列表 → 详情抽屉看 span 树、工具/Ops 与回放；「审批决议」页签查 durable wait 的终态历史。"
      />
      <div className="mt-3">
        <Tabs value={view} onValueChange={(v) => setView(v as typeof view)} className="mb-3">
          <TabsList>
            <TabsTrigger value="traces">Traces</TabsTrigger>
            <TabsTrigger value="approvals">审批决议</TabsTrigger>
          </TabsList>
        </Tabs>
        {view === "approvals" ? (
          <ApprovalsView />
        ) : (
          <>
        {loading && !summary ? <div className="mb-4"><Shimmer className="h-4 w-72">加载中…</Shimmer></div> : <SummaryRow summary={summary} />}
        <DataTable
          columns={columns}
          data={data?.items ?? []}
          manual
          page={page}
          pageCount={totalPages}
          total={data?.total ?? 0}
          pageSize={pageSize}
          onPageChange={(p, s) => {
            if (s !== pageSize) setPageSize(s);
            void load(p, s);
          }}
          loading={loading && !data}
          showSearch={false}
          emptyMessage={hasFilter ? "无匹配结果，可调整筛选后重试。" : "暂无 agent trace（跑一轮会话后可查）。"}
          error={error && !data ? { message: error } : null}
          onRetry={() => void load(page, pageSize)}
          onRowActivate={(item) => setSelected(item)}
          toolbarLeft={
            <>
              <Tabs value={range} onValueChange={(v) => setRange(v as typeof range)}>
                <TabsList>
                  {RANGES.map((r) => (
                    <TabsTrigger key={r.value} value={r.value}>{r.label}</TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <Tabs value={status} onValueChange={setStatus}>
                <TabsList>
                  {STATUSES.map((s) => (
                    <TabsTrigger key={s.value || "all"} value={s.value}>{s.label}</TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={errorOnly}
                  onChange={(e) => setErrorOnly(e.target.checked)}
                  className="size-3.5 accent-foreground"
                />
                仅错误
              </label>
              <form
                onSubmit={(e) => { e.preventDefault(); void load(1, pageSize); }}
                className="flex items-center gap-2"
              >
                <Input
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  aria-label="按 userId 筛选" placeholder="userId"
                  className="h-8 w-36 font-mono text-xs"
                />
                <Input
                  value={sessionId}
                  onChange={(e) => setSessionId(e.target.value)}
                  aria-label="按 sessionId 筛选" placeholder="sessionId"
                  className="h-8 w-36 font-mono text-xs"
                />
                <Button type="submit" size="sm" disabled={loading}>
                  {loading ? <LoaderCircle className="animate-spin" /> : <Search />}
                  搜索
                </Button>
              </form>
            </>
          }
        />
        {error && data ? <div className="mt-3 text-xs text-destructive">{error}</div> : null}
          </>
        )}
      </div>
      <TraceDetailSheet
        item={selected}
        open={!!selected}
        onOpenChange={(open) => { if (!open) setSelected(null); }}
      />
    </div>
  );
}

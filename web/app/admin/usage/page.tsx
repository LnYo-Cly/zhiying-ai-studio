"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertCircle, LoaderCircle, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";
import { AnonymousVisitCard } from "./anonymous-visit-card";
import { ProviderCallLogsSection } from "./provider-call-logs";
import {
  getLlmUsageAggregates,
  listLlmUsageRecent,
  type LlmUsageAggregate,
  type LlmUsagePage,
  type LlmUsageRow,
} from "@/lib/zhiying/admin/ops-monitor";

const PAGE_SIZE = 30;
const LATENCY_SAMPLE_SIZE = 200;

function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function formatMs(value: number | null): string {
  if (value == null) return "—";
  return `${value} ms`;
}

const recentColumns: ColumnDef<LlmUsageRow>[] = [
  {
    accessorKey: "timestamp",
    header: "时间",
    cell: ({ row }) =>
      row.original.timestamp ? (
        <span className="whitespace-nowrap text-muted-foreground">
          {new Date(row.original.timestamp).toLocaleString("zh-CN")}
        </span>
      ) : (
        "—"
      ),
  },
  {
    accessorKey: "userId",
    header: "用户",
    cell: ({ row }) => (
      <span className="block max-w-[140px] truncate font-mono text-xs">
        {row.original.userId ?? "—"}
      </span>
    ),
  },
  {
    accessorKey: "modelId",
    header: "模型",
    cell: ({ row }) => (
      <span className="font-mono text-xs" title={row.original.modelId ?? undefined}>{row.original.modelId ?? "—"}</span>
    ),
  },
  {
    accessorKey: "inputTokens",
    header: "入 token",
    cell: ({ row }) => <span className="tabular-nums">{row.original.inputTokens ?? "—"}</span>,
  },
  {
    accessorKey: "outputTokens",
    header: "出 token",
    cell: ({ row }) => <span className="tabular-nums">{row.original.outputTokens ?? "—"}</span>,
  },
  {
    accessorKey: "totalMs",
    header: "耗时",
    cell: ({ row }) =>
      row.original.totalMs != null ? (
        <span className="whitespace-nowrap text-muted-foreground">{row.original.totalMs} ms</span>
      ) : (
        "—"
      ),
  },
  {
    accessorKey: "status",
    header: "状态",
    cell: ({ row }) => (
      <Badge variant={row.original.status === "ok" ? "outline" : "destructive"}>
        {row.original.status}
      </Badge>
    ),
  },
];

const aggregateColumns: ColumnDef<LlmUsageAggregate>[] = [
  {
    accessorKey: "day",
    header: "日期",
    cell: ({ row }) => (
      <span className="whitespace-nowrap text-muted-foreground">{row.original.day}</span>
    ),
  },
  {
    accessorKey: "userId",
    header: "用户",
    cell: ({ row }) => (
      <span className="block max-w-[140px] truncate font-mono text-xs" title={row.original.userId || undefined}>{row.original.userId}</span>
    ),
  },
  {
    accessorKey: "modelId",
    header: "模型",
    cell: ({ row }) => <span className="font-mono text-xs" title={row.original.modelId || undefined}>{row.original.modelId}</span>,
  },
  {
    accessorKey: "requestCount",
    header: "请求数",
    cell: ({ row }) => <span className="tabular-nums">{row.original.requestCount}</span>,
  },
  {
    accessorKey: "inputTokens",
    header: "入 token",
    cell: ({ row }) => <span className="tabular-nums">{row.original.inputTokens}</span>,
  },
  {
    accessorKey: "outputTokens",
    header: "出 token",
    cell: ({ row }) => <span className="tabular-nums">{row.original.outputTokens}</span>,
  },
  {
    accessorKey: "cacheTokens",
    header: "缓存命中",
    cell: ({ row }) => <span className="tabular-nums">{row.original.cacheTokens}</span>,
  },
  {
    id: "avgLatency",
    header: "平均耗时",
    cell: ({ row }) =>
      row.original.requestCount > 0 ? (
        <span className="text-muted-foreground">
          {Math.round(row.original.latencyMsSum / row.original.requestCount)} ms
        </span>
      ) : (
        "—"
      ),
  },
  {
    accessorKey: "latencyMsMax",
    header: "最大耗时",
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.original.latencyMsMax} ms</span>
    ),
  },
  {
    accessorKey: "errorCount",
    header: "错误",
    cell: ({ row }) =>
      row.original.errorCount > 0 ? (
        <Badge variant="destructive">{row.original.errorCount}</Badge>
      ) : (
        <span className="text-muted-foreground">0</span>
      ),
  },
];

function renderRecentDetail(r: LlmUsageRow): ReactNode {
  return (
    <>
      <div className="mb-1 text-[11px] font-bold text-muted-foreground">provider / request</div>
      <div className="mb-2 font-mono text-xs">
        {r.providerId ?? "—"} · {r.requestId ?? "—"}
      </div>
      {r.errorMessage ? (
        <>
          <div className="mb-1 text-[11px] font-bold text-destructive">异常</div>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-card p-2 text-[11px] text-destructive">
            {r.errorMessage}
          </pre>
        </>
      ) : null}
    </>
  );
}

export default function AdminUsagePage() {
  const [model, setModel] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<LlmUsagePage | null>(null);
  const [aggregates, setAggregates] = useState<LlmUsageAggregate[] | null>(null);
  const [latencyStats, setLatencyStats] = useState<{ count: number; p50: number | null; p99: number | null; max: number | null }>({
    count: 0,
    p50: null,
    p99: null,
    max: null,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [r, a, latencySample] = await Promise.all([
        listLlmUsageRecent({ page: 1, size: PAGE_SIZE, modelId: model || undefined, status: status || undefined }),
        getLlmUsageAggregates({ modelId: model || undefined }),
        listLlmUsageRecent({ page: 1, size: LATENCY_SAMPLE_SIZE, modelId: model || undefined, status: status || undefined }),
      ]);
      setRecent(r);
      // status 只作用于 recent；聚合按 model 过滤，若带 status 再在前端收窄有 error 的天。
      const aggregates = status.trim()
        ? a.filter((row) => {
            const s = status.trim().toLowerCase();
            if (s === "error") return row.errorCount > 0;
            if (s === "ok") return row.errorCount === 0;
            return true;
          })
        : a;
      setAggregates(aggregates);
      const latencies = latencySample.items
        .map((item) => item.totalMs)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value))
        .sort((left, right) => left - right);
      setLatencyStats({
        count: latencies.length,
        p50: percentile(latencies, 50),
        p99: percentile(latencies, 99),
        max: latencies.length ? latencies[latencies.length - 1] : null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载用量数据失败。");
    } finally {
      setLoading(false);
    }
  }, [model, status]);

  // 文本筛选只在提交时生效（按钮/回车）；这里不随输入逐键触发请求。
  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="用量监控"
        description="LLM 调用的 token / 耗时 / 错误。成本与扣费以「审计/积分」账本为准；此处补账本不存的明细。"
      >
        <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => void load()}>
          {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          刷新
        </Button>
      </AdminPageHeader>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
        className="mt-3 flex h-8 flex-wrap items-center gap-2"
      >
        <Input
          value={model}
          onChange={(e) => setModel(e.target.value)}
          aria-label="按模型筛选" placeholder="模型 modelId"
          className="h-8 w-40 rounded-md border-border/60 text-[13px]"
        />
        <Input
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="按状态筛选" placeholder="状态 ok / error"
          className="h-8 w-40 rounded-md border-border/60 text-[13px]"
        />
        <Button type="submit" size="sm" variant="secondary" disabled={loading}>
          {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
          筛选
        </Button>
      </form>

      {error ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span className="flex-1">{error}</span>
          <Button variant="outline" size="xs" onClick={() => void load()}>
            重试
          </Button>
        </div>
      ) : null}

      {/* Recent raw requests */}
      <div className="mt-3 grid gap-2 sm:grid-cols-4">
        <div className="rounded-md border border-border/60 px-3 py-2">
          <div className="text-xs text-muted-foreground">样本数（最近）</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums">{latencyStats.count}</div>
        </div>
        <div className="rounded-md border border-border/60 px-3 py-2">
          <div className="text-xs text-muted-foreground">p50 耗时</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums">{formatMs(latencyStats.p50)}</div>
        </div>
        <div className="rounded-md border border-border/60 px-3 py-2">
          <div className="text-xs text-muted-foreground">p99 耗时</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums">{formatMs(latencyStats.p99)}</div>
        </div>
        <div className="rounded-md border border-border/60 px-3 py-2">
          <div className="text-xs text-muted-foreground">最大耗时</div>
          <div className="mt-0.5 text-base font-semibold tabular-nums">{formatMs(latencyStats.max)}</div>
        </div>
      </div>

      <h2 className="mb-2 mt-5 text-xs font-medium uppercase tracking-wide text-muted-foreground">最近请求</h2>
      <DataTable<LlmUsageRow>
        columns={recentColumns}
        data={recent?.items ?? []}
        loading={loading && !recent}
        showSearch
        searchPlaceholder="按模型 / 用户筛选…"
        emptyMessage="暂无记录（发起一次 Agent 对话或文本生成后会出现）。"
        getRowId={(r) => String(r.id)}
        renderExpanded={renderRecentDetail}
      />

      {/* Daily aggregates */}
      <h2 className="mb-2 mt-5 text-xs font-medium uppercase tracking-wide text-muted-foreground">按日聚合（近 30 天）</h2>
      <DataTable<LlmUsageAggregate>
        columns={aggregateColumns}
        data={aggregates ?? []}
        loading={loading && !aggregates}
        showSearch
        searchPlaceholder="按模型 / 用户筛选…"
        emptyMessage="暂无聚合数据。"
      />

      {/* provider_call_log：多渠道调度每次调用一行（含 ASR 等同步链路落地后的记录） */}
      <ProviderCallLogsSection />

      <AnonymousVisitCard />
    </div>
  );
}

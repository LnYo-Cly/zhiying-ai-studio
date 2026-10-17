"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { LoaderCircle, RefreshCw, Search } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import {
  listRequestLogs,
  type RequestLogPage,
  type RequestLogRow,
} from "@/lib/zhiying/admin/ops-monitor";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";
import { formatDurationMs } from "@/lib/zhiying/admin/format-duration";

const METHODS = [
  { value: "", label: "全部" },
  { value: "GET", label: "GET" },
  { value: "POST", label: "POST" },
  { value: "PUT", label: "PUT" },
  { value: "PATCH", label: "PATCH" },
  { value: "DELETE", label: "DELETE" },
] as const;

const AUTO_REFRESH_MS = 8000;

function methodVariant(method: string | null): "outline" | "secondary" | "destructive" {
  const m = (method || "").toUpperCase();
  if (m === "DELETE") return "destructive";
  if (m === "GET") return "outline";
  return "secondary"; // POST / PUT / PATCH
}

/** Pretty-print JSON payloads; fall back to raw text for non-JSON. */
function tryPretty(v: string | null): string {
  if (!v) return "—";
  try {
    return JSON.stringify(JSON.parse(v), null, 2);
  } catch {
    return v;
  }
}

const columns: ColumnDef<RequestLogRow>[] = [
  {
    header: "时间",
    accessorKey: "timestamp",
    cell: ({ row }) =>
      row.original.timestamp ? new Date(row.original.timestamp).toLocaleString("zh-CN") : "—",
  },
  {
    header: "Method",
    accessorKey: "httpMethod",
    cell: ({ row }) => (
      <Badge variant={methodVariant(row.original.httpMethod)}>
        {row.original.httpMethod || "—"}
      </Badge>
    ),
  },
  {
    header: "Path",
    accessorKey: "path",
    cell: ({ row }) => (
      <span className="block max-w-[280px] truncate font-mono text-xs" title={row.original.path || undefined}>
        {row.original.path || "—"}
      </span>
    ),
  },
  {
    header: "状态",
    accessorKey: "status",
    cell: ({ row }) => (
      <Badge
        variant={
          row.original.status >= 400 || !!row.original.errorType ? "destructive" : "outline"
        }
      >
        {row.original.status}
      </Badge>
    ),
  },
  {
    header: "耗时",
    accessorKey: "durationMs",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums text-muted-foreground">
        {formatDurationMs(row.original.durationMs)}
      </span>
    ),
  },
  {
    header: "RequestId",
    accessorKey: "requestId",
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">
        {row.original.requestId || "—"}
      </span>
    ),
  },
];

export default function AdminRequestsPage() {
  const [q, setQ] = useState("");
  const [method, setMethod] = useState("");
  const [statusText, setStatusText] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<RequestLogPage | null>(null);
  const [auto, setAuto] = useState(false);

  const statusNum = (() => {
    if (!statusText.trim()) return undefined;
    const n = Number.parseInt(statusText, 10);
    return Number.isFinite(n) ? n : undefined;
  })();

  const load = useCallback(
    async (
      nextPage: number,
      query: string,
      methodVal: string,
      statusVal: number | undefined,
      size: number,
    ) => {
      setLoading(true);
      setError(null);
      try {
        const result = await listRequestLogs({
          q: query,
          method: methodVal || undefined,
          status: statusVal,
          page: nextPage,
          size,
        });
        setData(result);
        setPage(result.page);
      } catch (err: unknown) {
        // keep last good snapshot; do NOT null data
        setError(err instanceof Error ? err.message : "加载请求日志失败。");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // method tab change reloads page 1; q/status apply on submit
  useEffect(() => {
    void load(1, q, method, statusNum, pageSize);
  }, [method, load]);

  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => void load(page, q, method, statusNum, pageSize), AUTO_REFRESH_MS);
    return () => clearInterval(t);
  }, [auto, page, q, method, statusNum, pageSize, load]);

  function onSearch(e: FormEvent) {
    e.preventDefault();
    void load(1, q, method, statusNum, pageSize);
  }

  function clearFilters() {
    setQ("");
    setStatusText("");
    setMethod("");
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;
  const hasFilter = q !== "" || method !== "" || statusText !== "";
  const rowHasError = (r: RequestLogRow) => !!r.errorType || !!r.errorMessage;

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="请求日志"
        description="trigger 模块内存环形缓冲（最新 1000 条），重启即丢，仅供实时排障、不可作为审计依据；审计请走「审计日志 / Agent Trace / 执行证据」。点行展开入参 / 出参 / 异常。"
      />

      <div className="mt-3">
        <DataTable
          columns={columns}
          data={data?.items ?? []}
          loading={loading && !data}
          showSearch={false}
          emptyMessage={
            hasFilter
              ? "无匹配结果，可调整筛选后重试。"
              : "暂无请求记录（缓冲仅保存进程内最新 1000 条，重启后清空）。"
          }
          manual
          page={page}
          pageCount={totalPages}
          total={data?.total ?? 0}
          pageSize={pageSize}
          onPageChange={(nextPage, nextSize) => {
            if (nextSize !== pageSize) setPageSize(nextSize);
            void load(nextPage, q, method, statusNum, nextSize);
          }}
          error={error ? { message: error } : null}
          onRetry={() => void load(page, q, method, statusNum, pageSize)}
          getRowId={(r) => String(r.id)}
          renderExpanded={(row) => (
            <div className="grid gap-3 text-xs">
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-muted-foreground">
                <span>
                  Handler:{" "}
                  <span className="font-mono text-foreground">{row.handler || "—"}</span>
                </span>
                <span>
                  Actor:{" "}
                  <span className="font-mono text-foreground">{row.actorUserId || "—"}</span>
                </span>
              </div>
              <DetailBlock label="入参 (args)" value={row.args} />
              <DetailBlock label="出参 (result)" value={row.result} />
              {rowHasError(row) ? (
                <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3">
                  <div className="mb-1 font-bold text-destructive">
                    异常{row.errorType ? ` · ${row.errorType}` : ""}
                  </div>
                  {row.errorMessage ? (
                    <div className="text-destructive">{row.errorMessage}</div>
                  ) : null}
                  {row.errorStack ? (
                    <pre className="mt-2 max-h-64 overflow-auto rounded bg-background p-2 font-mono text-xs text-muted-foreground">
                      {row.errorStack}
                    </pre>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
          toolbarLeft={
            <>
              <Tabs value={method} onValueChange={(v) => setMethod(v)}>
                <TabsList>
                  {METHODS.map((m) => (
                    <TabsTrigger key={m.value || "all"} value={m.value}>
                      {m.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <form onSubmit={onSearch} className="flex items-center gap-2">
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="搜索 path / handler / requestId / errorMessage / actor…"
                  className="h-8 w-[260px] text-xs"
                />
                <Input
                  value={statusText}
                  onChange={(e) => setStatusText(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="状态码"
                  className="h-8 w-24 text-xs"
                  inputMode="numeric"
                />
                <Button type="submit" size="sm" disabled={loading}>
                  {loading ? <LoaderCircle className="animate-spin" /> : <Search />}
                  搜索
                </Button>
              </form>
            </>
          }
          toolbar={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loading}
                onClick={() => void load(page, q, method, statusNum, pageSize)}
              >
                <RefreshCw className={cn(loading && "animate-spin")} />
                刷新
              </Button>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={auto}
                  onChange={(e) => setAuto(e.target.checked)}
                  className="size-3.5 accent-foreground"
                />
                自动刷新
              </label>
              {hasFilter ? (
                <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                  清除筛选
                </Button>
              ) : null}
            </>
          }
        />
      </div>
    </div>
  );
}

function DetailBlock({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <div className="mb-1 text-[11px] font-bold text-muted-foreground">{label}</div>
      <pre className="max-h-64 overflow-auto rounded-md border border-border bg-background p-2 font-mono text-xs text-foreground">
        {tryPretty(value)}
      </pre>
    </div>
  );
}

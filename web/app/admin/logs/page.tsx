"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { LoaderCircle, Search } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import {
  listAuditLogs,
  type AuditLogPage,
  type AuditLogRow,
} from "@/lib/zhiying/admin/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";

const PREFIXES = [
  { value: "", label: "全部" },
  { value: "admin.", label: "Admin" },
  { value: "admin.user.", label: "用户管理" },
  { value: "auth.", label: "Auth" },
  { value: "billing.", label: "Billing" },
  { value: "asset.", label: "Asset" },
  { value: "generation.", label: "Generation" },
] as const;

function resultVariant(result: string): "secondary" | "destructive" | "outline" {
  const r = (result || "").toLowerCase();
  if (r === "failure" || r === "failed" || r === "error") return "destructive";
  if (r === "success" || r === "ok") return "secondary";
  return "outline";
}

export default function AdminLogsPage() {
  const [q, setQ] = useState("");
  const [prefix, setPrefix] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AuditLogPage | null>(null);

  const load = useCallback(
    async (nextPage: number, query: string, actionPrefix: string, size: number) => {
      setLoading(true);
      setError(null);
      try {
        const result = await listAuditLogs({
          q: query,
          actionPrefix: actionPrefix || undefined,
          page: nextPage,
          size,
          days: 30,
        });
        setData(result);
        setPage(result.page);
        setPageSize(result.size);
      } catch (err: unknown) {
        // keep last good snapshot; do NOT null data
        setError(err instanceof Error ? err.message : "加载审计日志失败。");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // prefix tab change -> fresh query from page 1, reset text search
  useEffect(() => {
    void load(1, "", prefix, pageSize);
  }, [prefix, load]);

  function onSearch(e: FormEvent) {
    e.preventDefault();
    void load(1, q, prefix, pageSize);
  }

  function clearFilters() {
    setQ("");
    setPrefix("");
  }

  const columns: ColumnDef<AuditLogRow>[] = [
    {
      accessorKey: "createdAt",
      header: "时间",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground">
          {row.original.createdAt ? new Date(row.original.createdAt).toLocaleString("zh-CN") : "—"}
        </span>
      ),
    },
    {
      accessorKey: "action",
      header: "Action",
      cell: ({ row }) => <span className="font-mono text-[11px]">{row.original.action}</span>,
    },
    {
      accessorKey: "target",
      header: "Target",
      cell: ({ row }) => <span>{row.original.target}</span>,
    },
    {
      accessorKey: "result",
      header: "Result",
      cell: ({ row }) => <Badge variant={resultVariant(row.original.result)}>{row.original.result}</Badge>,
    },
    {
      accessorKey: "actorUserId",
      header: "Actor",
      cell: ({ row }) => (
        <span className="font-mono text-[11px] text-muted-foreground">{row.original.actorUserId || "—"}</span>
      ),
    },
    {
      accessorKey: "requestId",
      header: "Request",
      cell: ({ row }) => (
        <span className="font-mono text-[11px] text-muted-foreground">{row.original.requestId || "—"}</span>
      ),
    },
  ];

  const hasFilter = q !== "" || prefix !== "";
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="审计日志"
        description="读取 operations_audit_log（默认 30 天）。Admin 写操作与 auth/asset/generation 事件。"
      />

      <div className="mt-3">
      <DataTable
        columns={columns}
        data={data?.items ?? []}
        manual
        page={page}
        pageCount={totalPages}
        total={data?.total ?? 0}
        pageSize={pageSize}
        onPageChange={(p, s) => void load(p, q, prefix, s)}
        loading={loading && !data}
        showSearch={false}
        emptyMessage={
          hasFilter ? (
            <span>
              无匹配结果 ·{" "}
              <button type="button" className="rounded px-1 font-semibold text-accent-info transition hover:bg-accent-info/15" onClick={clearFilters}>
                清除筛选
              </button>
            </span>
          ) : (
            "暂无日志（确认 admin 写操作是否已触发审计）。"
          )
        }
        error={error && !data ? { message: error } : null}
        onRetry={() => void load(page, q, prefix, pageSize)}
        toolbarLeft={
          <>
            <Tabs
              value={prefix}
              onValueChange={(v) => {
                setPrefix(v);
                setQ("");
              }}
            >
              <TabsList>
                {PREFIXES.map((item) => (
                  <TabsTrigger key={item.value || "all"} value={item.value}>
                    {item.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <form onSubmit={onSearch} className="flex flex-1 items-center gap-2">
              <div className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="搜索 action / target / requestId / actor…"
                  className="h-8 rounded-md border-border/60 pl-8 text-[13px]"
                />
              </div>
              <Button type="submit" size="sm" disabled={loading}>
                {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
                搜索
              </Button>
            </form>
          </>
        }
      />

      </div>

      {error && data ? (
        <div className="mt-3 text-xs text-destructive">{error}</div>
      ) : null}
    </div>
  );
}

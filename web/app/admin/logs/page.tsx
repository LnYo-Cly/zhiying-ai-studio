"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, LoaderCircle, Search } from "lucide-react";

import { listAuditLogs, type AuditLogPage } from "@/lib/zhiying/admin/client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const PREFIXES = [
  { value: "", label: "全部" },
  { value: "admin.", label: "Admin" },
  { value: "auth.", label: "Auth" },
  { value: "asset.", label: "Asset" },
  { value: "generation.", label: "Generation" },
] as const;

const COLS = ["时间", "Action", "Target", "Result", "Actor", "Request"] as const;
const SKELETON_ROWS = 8;

function resultVariant(result: string): "secondary" | "destructive" | "outline" {
  const r = result.toLowerCase();
  if (r === "failure" || r === "failed" || r === "error") return "destructive";
  if (r === "success" || r === "ok") return "secondary";
  return "outline";
}

export default function AdminLogsPage() {
  const [q, setQ] = useState("");
  const [prefix, setPrefix] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AuditLogPage | null>(null);
  const pageSize = 20;

  const load = useCallback(async (nextPage: number, query: string, actionPrefix: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await listAuditLogs({
        q: query,
        actionPrefix: actionPrefix || undefined,
        page: nextPage,
        size: pageSize,
        days: 30,
      });
      setData(result);
      setPage(result.page);
    } catch (err: unknown) {
      // keep last good snapshot; do NOT null data
      setError(err instanceof Error ? err.message : "加载审计日志失败。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(1, "", prefix);
  }, [prefix, load]);

  function onSearch(e: FormEvent) {
    e.preventDefault();
    void load(1, q, prefix);
  }

  function clearFilters() {
    setQ("");
    setPrefix("");
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;
  const hasFilter = q !== "" || prefix !== "";
  const showTable = !!data && data.items.length > 0;
  const refreshing = loading && !!data;

  return (
    <div className="p-6">
      <h1 className="text-lg font-black tracking-[-0.04em] text-foreground">审计日志</h1>
      <p className="mt-1 text-xs text-muted-foreground">
        读取 `operations_audit_log`（默认 30 天）。Admin 写操作与 auth/asset/generation 事件。
      </p>

      <Tabs
        value={prefix}
        onValueChange={(v) => {
          setPrefix(v);
          setQ("");
        }}
        className="mt-4"
      >
        <TabsList>
          {PREFIXES.map((item) => (
            <TabsTrigger key={item.value || "all"} value={item.value}>
              {item.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <form onSubmit={onSearch} className="mt-4 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索 action / target / requestId / actor…"
            className="pl-8"
          />
        </div>
        <Button type="submit" disabled={loading}>
          {loading ? <LoaderCircle className="animate-spin" /> : <Search />}
          搜索
        </Button>
      </form>

      <div className="mt-5">
        {error ? (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div className="flex-1">{error}</div>
            <Button variant="destructive" size="xs" disabled={loading} onClick={() => void load(page, q, prefix)}>
              重试
            </Button>
          </div>
        ) : null}

        {loading && !data ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {COLS.map((c) => (
                    <th key={c} className="px-3 py-2 font-bold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
                  <tr key={i}>
                    {COLS.map((c) => (
                      <td key={c} className="px-3 py-2">
                        <Skeleton className="h-3 w-full" />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : showTable ? (
          <div className={cn("overflow-x-auto rounded-lg border border-border", refreshing && "pointer-events-none opacity-70")}>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {COLS.map((c) => (
                    <th key={c} className="px-3 py-2 font-bold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-foreground">
                {data.items.map((row) => (
                  <tr key={row.id} className="hover:bg-muted">
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                      {row.createdAt ? new Date(row.createdAt).toLocaleString("zh-CN") : "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">{row.action}</td>
                    <td className="px-3 py-2">{row.target}</td>
                    <td className="px-3 py-2">
                      <Badge variant={resultVariant(row.result)}>{row.result}</Badge>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">{row.actorUserId || "—"}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">{row.requestId || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !data && !error ? (
          <div className="rounded-lg border border-border bg-card py-12 text-center text-xs text-muted-foreground">
            {hasFilter ? (
              <div className="flex flex-col items-center gap-3">
                <span>无匹配结果</span>
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  清除筛选
                </Button>
              </div>
            ) : (
              "暂无日志（确认 admin 写操作是否已触发审计）。"
            )}
          </div>
        ) : null}
      </div>

      {data && data.total > data.size ? (
        <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
          <div>
            共 {data.total} 条 · 第 {page} / {totalPages} 页
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => void load(page - 1, q, prefix)}
            >
              <ChevronLeft />
              上一页
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || loading}
              onClick={() => void load(page + 1, q, prefix)}
            >
              下一页
              <ChevronRight />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

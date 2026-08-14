"use client";

import { Fragment, useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  RefreshCw,
  Search,
} from "lucide-react";

import { listRequestLogs, type RequestLogPage } from "@/lib/zhiying/admin/client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const METHODS = [
  { value: "", label: "全部" },
  { value: "GET", label: "GET" },
  { value: "POST", label: "POST" },
  { value: "PUT", label: "PUT" },
  { value: "PATCH", label: "PATCH" },
  { value: "DELETE", label: "DELETE" },
] as const;

const COLS = ["时间", "Method", "Path", "状态", "耗时", "RequestId"] as const;
const SKELETON_ROWS = 8;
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

export default function AdminRequestsPage() {
  const [q, setQ] = useState("");
  const [method, setMethod] = useState("");
  const [statusText, setStatusText] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<RequestLogPage | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [auto, setAuto] = useState(false);
  const pageSize = 50;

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
    ) => {
      setLoading(true);
      setError(null);
      try {
        const result = await listRequestLogs({
          q: query,
          method: methodVal || undefined,
          status: statusVal,
          page: nextPage,
          size: pageSize,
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
    void load(1, q, method, statusNum);
  }, [method, load]);

  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => void load(page, q, method, statusNum), AUTO_REFRESH_MS);
    return () => clearInterval(t);
  }, [auto, page]);

  function onSearch(e: FormEvent) {
    e.preventDefault();
    setExpanded(null);
    void load(1, q, method, statusNum);
  }

  function clearFilters() {
    setQ("");
    setStatusText("");
    setMethod("");
    setExpanded(null);
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;
  const hasFilter = q !== "" || method !== "" || statusText !== "";
  const showTable = !!data && data.items.length > 0;
  const refreshing = loading && !!data;

  return (
    <div className="p-6">
      <h1 className="text-lg font-black tracking-[-0.04em] text-foreground">请求日志</h1>
      <p className="mt-1 text-xs text-muted-foreground">
        trigger 模块内存环形缓冲（最新 1000 条）。点行展开入参 / 出参 / 异常。
      </p>

      <Tabs
        value={method}
        onValueChange={(v) => {
          setMethod(v);
          setExpanded(null);
        }}
        className="mt-4"
      >
        <TabsList>
          {METHODS.map((m) => (
            <TabsTrigger key={m.value || "all"} value={m.value}>
              {m.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <form onSubmit={onSearch} className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索 path / handler / requestId / errorMessage / actor…"
            className="pl-8"
          />
        </div>
        <Input
          value={statusText}
          onChange={(e) => setStatusText(e.target.value.replace(/[^0-9]/g, ""))}
          placeholder="状态码"
          className="w-28"
          inputMode="numeric"
        />
        <Button type="submit" disabled={loading}>
          {loading ? <LoaderCircle className="animate-spin" /> : <Search />}
          搜索
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={loading}
          onClick={() => {
            setExpanded(null);
            void load(page, q, method, statusNum);
          }}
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
      </form>

      <div className="mt-5">
        {error ? (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div className="flex-1">{error}</div>
            <Button
              variant="destructive"
              size="xs"
              disabled={loading}
              onClick={() => void load(page, q, method, statusNum)}
            >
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
          <div
            className={cn(
              "overflow-x-auto rounded-lg border border-border",
              refreshing && "pointer-events-none opacity-70",
            )}
          >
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
                {data.items.map((row) => {
                  const open = expanded === row.id;
                  const hasError = !!row.errorType || !!row.errorMessage;
                  return (
                    <Fragment key={row.id}>
                      <tr
                        className={cn("cursor-pointer hover:bg-muted", open && "bg-muted")}
                        onClick={() => setExpanded(open ? null : row.id)}
                      >
                        <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                          <span className="flex items-center gap-1.5">
                            <ChevronDown
                              className={cn("size-3 shrink-0 transition", open && "rotate-180")}
                            />
                            {row.timestamp
                              ? new Date(row.timestamp).toLocaleString("zh-CN")
                              : "—"}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <Badge variant={methodVariant(row.httpMethod)}>
                            {row.httpMethod || "—"}
                          </Badge>
                        </td>
                        <td className="max-w-[280px] truncate px-3 py-2 font-mono text-[11px]">
                          {row.path || "—"}
                        </td>
                        <td className="px-3 py-2">
                          <Badge variant={row.status >= 400 ? "destructive" : "secondary"}>
                            {row.status}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">
                          {row.durationMs} ms
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">
                          {row.requestId || "—"}
                        </td>
                      </tr>
                      {open ? (
                        <tr className="bg-card">
                          <td colSpan={COLS.length} className="px-4 py-3">
                            <div className="grid gap-3 text-xs">
                              <div className="flex flex-wrap gap-x-6 gap-y-1 text-muted-foreground">
                                <span>
                                  Handler:{" "}
                                  <span className="font-mono text-foreground">
                                    {row.handler || "—"}
                                  </span>
                                </span>
                                <span>
                                  Actor:{" "}
                                  <span className="font-mono text-foreground">
                                    {row.actorUserId || "—"}
                                  </span>
                                </span>
                              </div>
                              <DetailBlock label="入参 (args)" value={row.args} />
                              <DetailBlock label="出参 (result)" value={row.result} />
                              {hasError ? (
                                <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3">
                                  <div className="mb-1 font-bold text-destructive">
                                    异常{row.errorType ? ` · ${row.errorType}` : ""}
                                  </div>
                                  {row.errorMessage ? (
                                    <div className="text-destructive">{row.errorMessage}</div>
                                  ) : null}
                                  {row.errorStack ? (
                                    <pre className="mt-2 max-h-64 overflow-auto rounded bg-background p-2 font-mono text-[11px] text-muted-foreground">
                                      {row.errorStack}
                                    </pre>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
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
              "暂无请求记录（缓冲仅保存进程内最新 1000 条，重启后清空）。"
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
              onClick={() => {
                setExpanded(null);
                void load(page - 1, q, method, statusNum);
              }}
            >
              <ChevronLeft />
              上一页
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || loading}
              onClick={() => {
                setExpanded(null);
                void load(page + 1, q, method, statusNum);
              }}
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

function DetailBlock({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <div className="mb-1 text-[11px] font-bold text-muted-foreground">{label}</div>
      <pre className="max-h-64 overflow-auto rounded-md border border-border bg-background p-2 font-mono text-[11px] text-foreground">
        {tryPretty(value)}
      </pre>
    </div>
  );
}

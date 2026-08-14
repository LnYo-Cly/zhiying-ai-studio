"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getLlmUsageAggregates,
  listLlmUsageRecent,
  type LlmUsageAggregate,
  type LlmUsagePage,
} from "@/lib/zhiying/admin/client";

const PAGE_SIZE = 30;

export default function AdminUsagePage() {
  const [model, setModel] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<LlmUsagePage | null>(null);
  const [aggregates, setAggregates] = useState<LlmUsageAggregate[] | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [r, a] = await Promise.all([
        listLlmUsageRecent({ page: 1, size: PAGE_SIZE, modelId: model || undefined, status: status || undefined }),
        getLlmUsageAggregates({}),
      ]);
      setRecent(r);
      setAggregates(a);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载用量数据失败。");
    } finally {
      setLoading(false);
    }
  }, [model, status]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="p-6">
      <h1 className="text-lg font-black tracking-[-0.04em] text-foreground">用量监控</h1>
      <p className="mt-1 text-xs text-muted-foreground">
        LLM 调用的 token / 耗时 / 错误。成本与扣费仍以「审计/积分」账本为准；此处补账本不存的明细。
        最近请求为内存缓冲（重启清空），下方为按日聚合。
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
        className="mt-4 flex flex-wrap items-center gap-2"
      >
        <Input
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="模型 modelId"
          className="h-8 w-40"
        />
        <Input
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          placeholder="状态 ok / error"
          className="h-8 w-40"
        />
        <Button type="submit" size="sm" disabled={loading}>
          {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
          筛选
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => void load()}>
          <RefreshCw className="size-3.5" />
          刷新
        </Button>
      </form>

      {error ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <Button variant="outline" size="xs" onClick={() => void load()}>
            重试
          </Button>
        </div>
      ) : null}

      {/* Recent raw requests */}
      <h2 className="mb-3 mt-6 text-sm font-bold text-muted-foreground">最近请求</h2>
      {loading && !recent ? (
        <RecentSkeleton />
      ) : !recent || recent.items.length === 0 ? (
        <div className="rounded-lg border border-border bg-card py-12 text-center text-xs text-muted-foreground">
          暂无记录（发起一次 Agent 对话或文本生成后会出现）。
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-card text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-bold">时间</th>
                <th className="px-3 py-2 font-bold">用户</th>
                <th className="px-3 py-2 font-bold">模型</th>
                <th className="px-3 py-2 font-bold">入 token</th>
                <th className="px-3 py-2 font-bold">出 token</th>
                <th className="px-3 py-2 font-bold">耗时</th>
                <th className="px-3 py-2 font-bold">状态</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-foreground">
              {recent.items.map((row) => (
                <Fragment key={row.id}>
                  <tr
                    className="cursor-pointer hover:bg-muted"
                    onClick={() => setExpanded((c) => (c === row.id ? null : row.id))}
                  >
                    <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                      {row.timestamp ? new Date(row.timestamp).toLocaleString("zh-CN") : "—"}
                    </td>
                    <td className="max-w-[140px] truncate px-3 py-2 font-mono text-[11px]">
                      {row.userId ?? "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">{row.modelId ?? "—"}</td>
                    <td className="px-3 py-2">{row.inputTokens ?? "—"}</td>
                    <td className="px-3 py-2">{row.outputTokens ?? "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                      {row.totalMs != null ? `${row.totalMs} ms` : "—"}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant={row.status === "ok" ? "outline" : "destructive"}>
                        {row.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {expanded === row.id ? (
                        <ChevronDown className="size-4" />
                      ) : (
                        <ChevronRight className="size-4" />
                      )}
                    </td>
                  </tr>
                  {expanded === row.id ? (
                    <tr>
                      <td colSpan={8} className="bg-background px-3 py-3">
                        <div className="mb-1 text-[11px] font-bold text-muted-foreground">
                          provider / request
                        </div>
                        <div className="mb-2 font-mono text-[11px]">
                          {row.providerId ?? "—"} · {row.requestId ?? "—"}
                        </div>
                        {row.errorMessage ? (
                          <>
                            <div className="mb-1 text-[11px] font-bold text-destructive">异常</div>
                            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-card p-2 text-[11px] text-destructive">
                              {row.errorMessage}
                            </pre>
                          </>
                        ) : null}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Daily aggregates */}
      <h2 className="mb-3 mt-8 text-sm font-bold text-muted-foreground">按日聚合（近 30 天）</h2>
      {loading && !aggregates ? (
        <Skeleton className="h-40 w-full" />
      ) : !aggregates || aggregates.length === 0 ? (
        <div className="rounded-lg border border-border bg-card py-12 text-center text-xs text-muted-foreground">
          暂无聚合数据。
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-card text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-bold">日期</th>
                <th className="px-3 py-2 font-bold">用户</th>
                <th className="px-3 py-2 font-bold">模型</th>
                <th className="px-3 py-2 font-bold">请求数</th>
                <th className="px-3 py-2 font-bold">入 token</th>
                <th className="px-3 py-2 font-bold">出 token</th>
                <th className="px-3 py-2 font-bold">平均耗时</th>
                <th className="px-3 py-2 font-bold">最大耗时</th>
                <th className="px-3 py-2 font-bold">错误</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-foreground">
              {aggregates.map((a, i) => (
                <tr key={`${a.day}-${a.userId}-${a.modelId}-${i}`}>
                  <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{a.day}</td>
                  <td className="max-w-[140px] truncate px-3 py-2 font-mono text-[11px]">{a.userId}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{a.modelId}</td>
                  <td className="px-3 py-2">{a.requestCount}</td>
                  <td className="px-3 py-2">{a.inputTokens}</td>
                  <td className="px-3 py-2">{a.outputTokens}</td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {a.requestCount > 0 ? `${Math.round(a.latencyMsSum / a.requestCount)} ms` : "—"}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{a.latencyMsMax} ms</td>
                  <td className="px-3 py-2">
                    {a.errorCount > 0 ? (
                      <Badge variant="destructive">{a.errorCount}</Badge>
                    ) : (
                      <span className="text-muted-foreground">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function RecentSkeleton() {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-xs">
        <tbody className="divide-y divide-border">
          {Array.from({ length: 8 }).map((_, i) => (
            <tr key={i}>
              {Array.from({ length: 8 }).map((__, j) => (
                <td key={j} className="px-3 py-2.5">
                  <Skeleton className="h-3.5 w-full" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

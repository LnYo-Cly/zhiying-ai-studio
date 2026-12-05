"use client";

import { useCallback, useEffect, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertCircle, LoaderCircle, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "../_components/data-table";
import {
  getPageVisitSummary,
  type PageVisitDaily,
  type PageVisitSummary,
} from "@/lib/zhiying/admin/page-visits";

const WINDOWS = [7, 14, 30] as const;

const dailyColumns: ColumnDef<PageVisitDaily>[] = [
  {
    accessorKey: "day",
    header: "日期",
    cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground">{row.original.day}</span>,
  },
  {
    accessorKey: "routeGroup",
    header: "路由分组",
    cell: ({ row }) => <Badge variant="outline">{row.original.routeGroup}</Badge>,
  },
  {
    accessorKey: "pvCount",
    header: "PV",
    cell: ({ row }) => <span className="tabular-nums">{row.original.pvCount}</span>,
  },
];

/** Y9-G13 匿名访问卡片：零个人数据，只有日 × 粗粒度路由分组。 */
export function AnonymousVisitCard() {
  const [days, setDays] = useState<number>(14);
  const [summary, setSummary] = useState<PageVisitSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSummary(await getPageVisitSummary(days));
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载匿名访问统计失败。");
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="mt-8 border-t border-border/60 pt-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold text-muted-foreground">
            匿名页面访问统计（零个人数据）
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            只聚合自然日与粗粒度路由分组；不采集 IP、User-Agent、用户 ID、Cookie 或会话指纹。
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {WINDOWS.map((value) => (
            <Button
              key={value}
              type="button"
              size="xs"
              variant={days === value ? "secondary" : "ghost"}
              onClick={() => setDays(value)}
            >
              {value} 天
            </Button>
          ))}
          <Button type="button" size="xs" variant="outline" disabled={loading} onClick={() => void load()}>
            {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            刷新
          </Button>
        </div>
      </div>

      {error ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span className="flex-1">{error}</span>
          <Button variant="outline" size="xs" onClick={() => void load()}>
            重试
          </Button>
        </div>
      ) : null}

      <div className="mt-4 grid divide-y divide-border/60 border-y border-border/60 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Metric label={`近 ${summary?.days ?? days} 天 PV`} value={summary?.totalPv} />
        <Metric label="今日 PV" value={summary?.todayPv} />
        <Metric label="昨日 PV" value={summary?.yesterdayPv} />
      </div>

      <div className="mt-4">
        <DataTable<PageVisitDaily>
          columns={dailyColumns}
          data={summary?.daily ?? []}
          loading={loading && !summary}
          showSearch={false}
          pageSize={10}
          emptyMessage="暂无匿名访问记录（公开入口接入 beacon 后出现）。"
        />
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value?: number }) {
  return (
    <div className="py-3 sm:px-4 sm:first:pl-0 sm:last:pr-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-base font-semibold tabular-nums">{value ?? "—"}</div>
    </div>
  );
}

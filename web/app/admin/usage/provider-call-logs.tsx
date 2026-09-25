"use client";

// 供应商调用日志（provider_call_log）观测区：
// 多渠道调度每次调用一行——渠道、归属（platform/BYOK user）、结果、耗时。
// 已有 admin 接口 /api/v1/admin/provider-call-logs，本区块是唯一页面入口。
// ASR 转写等同步链路走 ProviderResolver + ProviderCallLogPort 后也会落此表。

import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { LoaderCircle, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable } from "../_components/data-table";
import { formatDurationMs } from "@/lib/zhiying/admin/format-duration";
import {
  listProviderCallLogs,
  type ProviderCallLogPage,
  type ProviderCallLogRow,
} from "@/lib/zhiying/admin/observability";

const STATUS_OPTIONS = [
  { value: "all", label: "全部状态" },
  { value: "success", label: "success" },
  { value: "failure", label: "failure" },
  { value: "timeout", label: "timeout" },
] as const;

function statusVariant(status: string | null): "outline" | "destructive" | "secondary" {
  if (status === "success") return "outline";
  if (status === "failure" || status === "timeout") return "destructive";
  return "secondary";
}

function ownerLabel(owner: string | null): string {
  if (!owner || owner === "platform") return "平台";
  if (owner.startsWith("user:")) return `BYOK ${owner.slice(5)}`;
  return owner;
}

function renderExpanded(row: ProviderCallLogRow): ReactNode {
  return (
    <div className="space-y-1 font-mono text-[11px] text-muted-foreground">
      <div>
        request {row.requestId ?? "—"} · instance {row.providerInstanceId ?? "—"} · credential{" "}
        {row.credentialId ?? "—"} · owner {row.owner ?? "—"}
      </div>
      {row.errorCode ? <div className="text-destructive">errorCode {row.errorCode}</div> : null}
      {row.errorMessage ? (
        <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-md border border-destructive/30 bg-destructive/10 p-2 text-destructive">
          {row.errorMessage}
        </pre>
      ) : null}
    </div>
  );
}

const columns: ColumnDef<ProviderCallLogRow>[] = [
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
    accessorKey: "modelId",
    header: "模型 / 调用",
    cell: ({ row }) => (
      <div className="min-w-0 max-w-[220px]">
        <div className="truncate font-mono text-[11px]">{row.original.modelId ?? "—"}</div>
        <div className="truncate text-[11px] text-muted-foreground">
          {[row.original.modality, row.original.operation].filter(Boolean).join(" · ") || "—"}
        </div>
      </div>
    ),
  },
  {
    accessorKey: "channelName",
    header: "渠道",
    cell: ({ row }) => (
      <span className="font-mono text-[11px]" title={row.original.providerInstanceId ?? undefined}>
        {row.original.channelName ?? row.original.providerInstanceId ?? "—"}
      </span>
    ),
  },
  {
    accessorKey: "owner",
    header: "归属",
    cell: ({ row }) => (
      <span className="text-muted-foreground">{ownerLabel(row.original.owner)}</span>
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
    accessorKey: "status",
    header: "状态",
    cell: ({ row }) => (
      <Badge variant={statusVariant(row.original.status)}>{row.original.status ?? "—"}</Badge>
    ),
  },
  {
    id: "error",
    header: "错误",
    cell: ({ row }) =>
      row.original.errorMessage ? (
        <span
          className="block max-w-[200px] truncate text-xs text-destructive"
          title={row.original.errorMessage}
        >
          {row.original.errorMessage}
        </span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
];

export function ProviderCallLogsSection() {
  const [modelId, setModelId] = useState("");
  const [providerId, setProviderId] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [data, setData] = useState<ProviderCallLogPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (nextPage: number, size: number) => {
      setLoading(true);
      setError(null);
      try {
        const result = await listProviderCallLogs({
          modelId: modelId.trim() || undefined,
          providerInstanceId: providerId.trim() || undefined,
          status: status === "all" ? undefined : status,
          limit: size,
          offset: (nextPage - 1) * size,
        });
        setData(result);
        setPage(nextPage);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "加载供应商调用日志失败。");
      } finally {
        setLoading(false);
      }
    },
    [modelId, providerId, status],
  );

  // 文本筛选只在提交时生效；pageSize/status 变化即重查第一页。
  useEffect(() => {
    void load(1, pageSize);
  }, [pageSize, status]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;

  return (
    <section>
      <h2 className="mb-1 mt-5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        供应商调用（provider_call_log）
      </h2>
      <p className="mb-2 text-xs text-muted-foreground">
        多渠道调度每次调用一行：渠道、凭据归属、结果与耗时。ASR 转写走 ProviderResolver 后按
        operation=transcribe 落行（实例 siliconflow-asr），可用 modelId / 实例列过滤。
      </p>
      <DataTable<ProviderCallLogRow>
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
        emptyMessage="暂无调用日志（走多渠道路由的生成/媒体调用会落行）。"
        error={error && !data ? { message: error } : null}
        onRetry={() => void load(page, pageSize)}
        getRowId={(row) => String(row.id)}
        renderExpanded={renderExpanded}
        toolbarLeft={
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void load(1, pageSize);
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <Input
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              aria-label="按模型筛选"
              placeholder="modelId"
              className="h-8 w-40 font-mono text-xs"
            />
            <Input
              value={providerId}
              onChange={(e) => setProviderId(e.target.value)}
              aria-label="按供应商实例筛选"
              placeholder="providerInstanceId"
              className="h-8 w-40 font-mono text-xs"
            />
            <Select value={status} onValueChange={(v) => setStatus(String(v))}>
              <SelectTrigger className="h-8 w-32 text-xs" aria-label="按状态筛选">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="submit" size="sm" variant="secondary" disabled={loading}>
              {loading ? <LoaderCircle className="animate-spin" /> : <Search />}
              筛选
            </Button>
          </form>
        }
      />
      {error && data ? <div className="mt-2 text-xs text-destructive">{error}</div> : null}
    </section>
  );
}

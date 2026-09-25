"use client";

import { useCallback, useEffect, useState } from "react";
import { type ColumnDef } from "@tanstack/react-table";
import { AlertCircle, LoaderCircle, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import {
  listFeatureFlags,
  saveFeatureFlag,
  type FeatureFlagRow,
} from "@/lib/zhiying/admin/client";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";

const FLAG_LABELS: Record<string, string> = {
  "registration.enabled": "开放注册",
  "auth.login.enabled": "开放登录",
  "asset.write.enabled": "资产写入",
  "generation.api.enabled": "生成 API",
};

export default function AdminConfigPage() {
  const [rows, setRows] = useState<FeatureFlagRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyKeys, setBusyKeys] = useState<Set<string>>(new Set());

  const load = useCallback(() => {
    setError(null);
    listFeatureFlags()
      .then(setRows)
      .catch((err: unknown) => {
        // ponytail: keep last good snapshot on transient failure; do not null it.
        setError(err instanceof Error ? err.message : "加载功能开关失败。");
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggle(row: FeatureFlagRow) {
    setBusyKeys((prev) => new Set(prev).add(row.key));
    setError(null);
    try {
      const saved = await saveFeatureFlag({ key: row.key, enabled: !row.enabled });
      setRows((prev) => (prev ? prev.map((item) => (item.key === saved.key ? saved : item)) : [saved]));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "保存失败。");
    } finally {
      setBusyKeys((prev) => {
        const next = new Set(prev);
        next.delete(row.key);
        return next;
      });
    }
  }

  const columns: ColumnDef<FeatureFlagRow>[] = [
    {
      id: "label",
      header: "开关",
      cell: ({ row }) => (
        <span className="font-medium text-foreground">{FLAG_LABELS[row.original.key] ?? row.original.key}</span>
      ),
    },
    {
      id: "key",
      accessorKey: "key",
      header: "Key",
      cell: ({ row }) => <span className="font-mono text-[11px] text-muted-foreground">{row.original.key}</span>,
    },
    {
      id: "enabled",
      accessorKey: "enabled",
      header: "生效",
      cell: ({ row }) => (
        <Badge variant={row.original.enabled ? "secondary" : "outline"}>
          {row.original.enabled ? "开" : "关"}
        </Badge>
      ),
    },
    {
      id: "source",
      header: "来源",
      cell: ({ row }) => (
        <span className="text-muted-foreground">{row.original.hasDbOverride ? "DB 覆盖" : "Env 默认"}</span>
      ),
    },
    {
      id: "envDefault",
      header: "Env 默认",
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.envDefault ? "开" : "关"}</span>,
    },
    {
      id: "updated",
      header: "更新",
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {row.original.updatedAt ? new Date(row.original.updatedAt).toLocaleString("zh-CN") : "—"}
          {row.original.updatedBy ? ` · ${row.original.updatedBy}` : ""}
        </span>
      ),
    },
    {
      id: "actions",
      header: "操作",
      enableSorting: false,
      cell: ({ row }) => {
        const busy = busyKeys.has(row.original.key);
        return (
          <div className="text-right">
            <Button variant="outline" size="xs" disabled={busy} onClick={() => void toggle(row.original)}>
              {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : row.original.enabled ? "关闭" : "开启"}
            </Button>
          </div>
        );
      },
    },
  ];

  const loading = rows == null && !error;

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="系统配置"
        description="管理 operations_feature_flag kill switch。DB 覆盖优先于 env 默认；密钥与基础设施配置仍走 .env。"
      >
        <Button variant="outline" size="sm" onClick={() => load()} disabled={loading}>
          <RefreshCw className="size-3.5" />
          刷新
        </Button>
      </AdminPageHeader>

      {rows != null && error ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span className="flex-1">{error}</span>
          <Button variant="outline" size="xs" onClick={() => load()}>
            重试
          </Button>
        </div>
      ) : null}

      <div className="mt-3">
        <DataTable<FeatureFlagRow>
          columns={columns}
          data={rows ?? []}
          loading={loading}
          showSearch={false}
          emptyMessage={error ?? "暂无功能开关"}
          getRowId={(row) => row.key}
        />
      </div>
    </div>
  );
}

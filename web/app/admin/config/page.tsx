"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, LoaderCircle, RotateCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import {
  listFeatureFlags,
  saveFeatureFlag,
  type FeatureFlagRow,
} from "@/lib/zhiying/admin/client";

const FLAG_LABELS: Record<string, string> = {
  "registration.enabled": "开放注册",
  "auth.login.enabled": "开放登录",
  "asset.write.enabled": "资产写入",
  "generation.api.enabled": "生成 API",
};

const HEADERS = ["开关", "Key", "生效", "来源", "Env 默认", "更新", "操作"];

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

  const firstLoad = rows == null && !error;

  return (
    <div className="p-6">
      <h1 className="text-lg font-black tracking-[-0.04em] text-foreground">功能开关</h1>
      <p className="mt-1 text-xs text-muted-foreground">
        管理 `operations_feature_flag` kill switch。DB 覆盖优先于 env 默认；密钥与基础设施配置仍走 `.env`。
      </p>

      {rows != null && error ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <Button variant="outline" size="xs" onClick={() => load()}>
            <RotateCw className="size-3" />
            重试
          </Button>
        </div>
      ) : null}

      <div className="mt-5">
        {firstLoad ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {HEADERS.map((h, i) => (
                    <th key={h} className={`px-3 py-2 font-bold ${i === HEADERS.length - 1 ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {Array.from({ length: 4 }).map((_, r) => (
                  <tr key={r}>
                    {HEADERS.map((h, c) => (
                      <td key={h} className="px-3 py-2.5">
                        <Skeleton className={c === HEADERS.length - 1 ? "ml-auto h-3.5 w-12" : "h-3.5 w-full"} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : rows == null ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-10 text-center">
            <AlertCircle className="size-5 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">{error ?? "加载功能开关失败。"}</p>
            <Button variant="outline" size="sm" onClick={() => load()}>
              <RotateCw className="size-3.5" />
              重试
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-10 text-center">
            <p className="text-xs text-muted-foreground">暂无功能开关</p>
            <Button variant="outline" size="sm" onClick={() => load()}>
              <RotateCw className="size-3.5" />
              重试
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {HEADERS.map((h, i) => (
                    <th key={h} className={`px-3 py-2 font-bold ${i === HEADERS.length - 1 ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-foreground">
                {rows.map((row) => {
                  const busy = busyKeys.has(row.key);
                  return (
                    <tr key={row.key} className="hover:bg-muted">
                      <td className="px-3 py-2.5 font-bold text-foreground">
                        {FLAG_LABELS[row.key] ?? row.key}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">{row.key}</td>
                      <td className="px-3 py-2.5">
                        <Badge variant={row.enabled ? "secondary" : "outline"}>
                          {row.enabled ? "开" : "关"}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">
                        {row.hasDbOverride ? "DB 覆盖" : "Env 默认"}
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">{row.envDefault ? "开" : "关"}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">
                        {row.updatedAt ? new Date(row.updatedAt).toLocaleString("zh-CN") : "—"}
                        {row.updatedBy ? ` · ${row.updatedBy}` : ""}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => void toggle(row)}
                        >
                          {busy ? <LoaderCircle className="animate-spin" /> : row.enabled ? "关闭" : "开启"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

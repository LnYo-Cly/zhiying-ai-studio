"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Cpu,
  Gauge,
  HardDrive,
  MemoryStick,
  Network,
  RefreshCw,
} from "lucide-react";

import {
  getStorageMonitor,
  getSystemMonitor,
  type StorageSnapshot,
  type SystemSnapshot,
} from "@/lib/zhiying/admin/client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const REFRESH_MS = 10000;

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; system: SystemSnapshot; storage: StorageSnapshot };

/* ── formatters ── */

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatUptime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "—";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const parts: string[] = [];
  if (d) parts.push(`${d}天`);
  if (h) parts.push(`${h}时`);
  parts.push(`${m}分`);
  return parts.join(" ");
}

/** CPU load 是 0..1 的小数；磁盘/存储 usedPercent 后端已 ×100。 */
function cpuPct(v: number): string {
  return !Number.isFinite(v) || v < 0 ? "—" : `${(v * 100).toFixed(1)}%`;
}

function diskPct(v: number): string {
  return !Number.isFinite(v) || v < 0 ? "—" : `${v.toFixed(1)}%`;
}

function safeRatio(used: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(used)) return -1;
  return (used / total) * 100;
}

export default function AdminSystemPage() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback((opts: { initial?: boolean } = {}) => {
    const initial = opts.initial ?? false;
    let cancelled = false;
    if (initial) setState({ status: "loading" });
    else setRefreshing(true);
    Promise.all([getSystemMonitor(), getStorageMonitor()])
      .then(([system, storage]) => {
        if (cancelled) return;
        setState({ status: "ok", system, storage });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // keep last good snapshot; only flip to error when nothing loaded yet
        setState((prev) =>
          prev.status === "ok"
            ? prev
            : {
                status: "error",
                message: err instanceof Error ? err.message : "加载监控数据失败。",
              },
        );
      })
      .finally(() => {
        if (!cancelled) setRefreshing(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => load({ initial: true }), [load]);

  // 10s auto-refresh once we have data; clear on unmount
  useEffect(() => {
    if (state.status !== "ok") return;
    const t = setInterval(() => load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [state.status, load]);

  return (
    <div className="p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black tracking-[-0.04em] text-foreground">系统监控</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            主机 / JVM 遥测与存储健康，每 10 秒自动刷新。
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={refreshing} onClick={() => load()}>
          <RefreshCw className={cn(refreshing && "animate-spin")} />
          刷新
        </Button>
      </div>

      {state.status === "loading" ? <LoadingGrid /> : null}

      {state.status === "error" ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="flex-1">{state.message}</span>
          <Button variant="destructive" size="xs" onClick={() => load({ initial: true })}>
            重试
          </Button>
        </div>
      ) : null}

      {state.status === "ok" ? (
        <Body system={state.system} storage={state.storage} />
      ) : null}
    </div>
  );
}

function Body({
  system,
  storage,
}: {
  system: SystemSnapshot;
  storage: StorageSnapshot;
}) {
  const heapPct = safeRatio(system.memory.heapUsed, system.memory.heapMax);
  const physPct = safeRatio(system.memory.physicalUsed, system.memory.physicalTotal);
  const ts = system.timestamp ? new Date(system.timestamp).toLocaleString("zh-CN") : "—";

  return (
    <div className="mt-4 space-y-6">
      {/* 主机：CPU / 内存 / 磁盘 */}
      <section className="space-y-3">
        <SectionTitle icon={Cpu} label="主机" right={`运行 ${formatUptime(system.uptimeSeconds)} · 采样 ${ts}`} />

        <div className="grid gap-3 lg:grid-cols-3">
          {/* CPU */}
          <Card>
            <CardHeader>
              <CardDescription>CPU</CardDescription>
              <CardTitle className="text-2xl font-black text-foreground">
                {cpuPct(system.cpu.systemCpuLoad)}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <Metric label="系统负载" value={cpuPct(system.cpu.systemCpuLoad)} />
              <Metric label="进程负载" value={cpuPct(system.cpu.processCpuLoad)} />
              <Metric
                label="Load Average"
                value={
                  !Number.isFinite(system.cpu.systemLoadAverage) || system.cpu.systemLoadAverage < 0
                    ? "—"
                    : system.cpu.systemLoadAverage.toFixed(2)
                }
              />
              <Metric label="核心数" value={String(system.cpu.availableProcessors)} />
            </CardContent>
          </Card>

          {/* 内存 */}
          <Card>
            <CardHeader>
              <CardDescription>内存</CardDescription>
              <CardTitle className="flex items-center gap-2 text-base font-black text-foreground">
                <MemoryStick className="size-4" />
                堆 {diskPct(heapPct)}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div>
                <div className="mb-1 flex items-center justify-between text-muted-foreground">
                  <span>堆 Heap</span>
                  <span className="tabular-nums text-foreground">
                    {formatBytes(system.memory.heapUsed)} / {formatBytes(system.memory.heapMax)}
                  </span>
                </div>
                <Bar value={heapPct} />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-muted-foreground">
                  <span>物理 Physical</span>
                  <span className="tabular-nums text-foreground">
                    {formatBytes(system.memory.physicalUsed)} /{" "}
                    {formatBytes(system.memory.physicalTotal)}
                  </span>
                </div>
                <Bar value={physPct} />
              </div>
            </CardContent>
          </Card>

          {/* 磁盘 */}
          <Card>
            <CardHeader>
              <CardDescription>磁盘 FileStore</CardDescription>
              <CardTitle className="flex items-center gap-2 text-base font-black text-foreground">
                <HardDrive className="size-4" />
                {system.disks.length} 个挂载点
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {system.disks.length === 0 ? (
                <span className="text-muted-foreground">无可读磁盘。</span>
              ) : (
                system.disks.map((d, i) => (
                  <div key={`${d.mount ?? d.name ?? i}`}>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11px] text-foreground">
                        {d.name || d.mount || `disk-${i}`}
                      </span>
                      <span className="tabular-nums text-muted-foreground">{diskPct(d.usedPercent)}</span>
                    </div>
                    <Bar value={d.usedPercent} />
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      共 {formatBytes(d.total)} · 可用 {formatBytes(d.usable)}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </section>

      {/* 网络 */}
      <section className="space-y-3">
        <SectionTitle
          icon={Network}
          label="网络"
          right={system.network.throughputSupported ? "支持吞吐统计" : "吞吐统计不可用"}
        />
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {["接口", "状态", "MTU", "IPv4", "RX", "TX"].map((c) => (
                    <th key={c} className="px-3 py-2 font-bold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-foreground">
                {system.network.interfaces.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                      未枚举到网络接口。
                    </td>
                  </tr>
                ) : (
                  system.network.interfaces.map((iface, i) => (
                    <tr key={`${iface.name ?? i}`} className="hover:bg-muted">
                      <td className="px-3 py-2 font-mono text-[11px]">
                        {iface.displayName || iface.name || `iface-${i}`}
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant={iface.up ? "secondary" : "outline"}>
                          {iface.up ? "UP" : "DOWN"}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 tabular-nums text-muted-foreground">{iface.mtu || "—"}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">
                        {iface.ipv4 || "—"}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-muted-foreground">
                        {iface.rxBytes != null ? formatBytes(iface.rxBytes) : "—"}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-muted-foreground">
                        {iface.txBytes != null ? formatBytes(iface.txBytes) : "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </section>

      {/* 存储 */}
      <section className="space-y-3">
        <SectionTitle icon={Gauge} label="存储" />
        <StorageCard storage={storage} />
      </section>
    </div>
  );
}

function StorageCard({ storage }: { storage: StorageSnapshot }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardDescription>类型 {storage.type}</CardDescription>
          <Badge variant={storage.healthy ? "secondary" : "destructive"}>
            {storage.healthy ? "健康" : "异常"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        {storage.message ? (
          <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-destructive">
            {storage.message}
          </div>
        ) : null}

        {storage.buckets ? (
          storage.buckets.length === 0 ? (
            <span className="text-muted-foreground">未发现 bucket。</span>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-muted-foreground">
                  <tr>
                    {["Bucket", "创建时间", "对象数(≤1000)"].map((c) => (
                      <th key={c} className="px-3 py-2 font-bold">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-foreground">
                  {storage.buckets.map((b, i) => (
                    <tr key={`${b.name ?? i}`} className="hover:bg-muted">
                      <td className="px-3 py-2 font-mono text-[11px]">{b.name || "—"}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {b.creationDate ? new Date(b.creationDate).toLocaleString("zh-CN") : "—"}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-muted-foreground">
                        {b.objectCountApprox < 0 ? "—" : b.objectCountApprox}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : storage.local ? (
          <div className="space-y-2">
            <div className="mb-1 flex items-center justify-between text-muted-foreground">
              <span className="truncate font-mono text-[11px] text-foreground">{storage.local.root}</span>
              <span className="tabular-nums">{diskPct(storage.local.usedPercent)}</span>
            </div>
            <Bar value={storage.local.usedPercent} />
            <div className="text-[11px] text-muted-foreground">
              共 {formatBytes(storage.local.total)} · 可用 {formatBytes(storage.local.usable)}
            </div>
          </div>
        ) : (
          <span className="text-muted-foreground">无可显示的存储详情。</span>
        )}
      </CardContent>
    </Card>
  );
}

/* ── small presentational helpers ── */

function SectionTitle({
  icon: Icon,
  label,
  right,
}: {
  icon: typeof Cpu;
  label: string;
  right?: string;
}) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-bold text-muted-foreground">
      <Icon className="size-4" />
      {label}
      {right ? <span className="ml-auto text-[11px] font-normal text-muted-foreground">{right}</span> : null}
    </h2>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums text-foreground">{value}</span>
    </div>
  );
}

function Bar({ value }: { value: number }) {
  const finite = Number.isFinite(value) && value >= 0;
  const clamped = finite ? Math.max(0, Math.min(100, value)) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <div
        className={cn("h-full rounded-full transition-[width]", clamped >= 90 ? "bg-destructive" : "bg-foreground")}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

function LoadingGrid() {
  return (
    <div className="mt-4 grid gap-3 lg:grid-cols-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <Card key={i}>
          <CardHeader>
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-24" />
          </CardHeader>
          <CardContent className="space-y-2">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-1.5 w-full" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

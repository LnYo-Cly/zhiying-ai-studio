"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";

import {
  listAuditLogs,
  listOrders,
  listPlans,
  listProviders,
  listUsers,
  type AuditLogRow,
  type OrderRow,
  type PlanRow,
  type ProviderRow,
  type UserSummaryRow,
} from "@/lib/zhiying/admin/client";
import { listModels, type ModelRow } from "@/lib/zhiying/admin/model-catalog";
import {
  listGenerationTasks,
  listLlmUsageRecent,
  listRequestLogs,
  type GenerationTaskRow,
  type LlmUsagePage,
  type RequestLogPage,
} from "@/lib/zhiying/admin/ops-monitor";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminPageHeader } from "./_components/page-header";
import { NewUsersChart } from "./_components/user-growth-chart";
import { AuditActivityChart } from "./_components/audit-activity-chart";

type OverviewState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ok";
      providers: ProviderRow[];
      plans: PlanRow[];
      users: UserSummaryRow[];
      models: ModelRow[];
      orders: OrderRow[];
      ordersTotal: number;
      auditEvents: AuditLogRow[];
      auditTotal14d: number;
      genTasks: GenerationTaskRow[];
      llmRecent: LlmUsagePage;
      requestLogs: RequestLogPage;
    };

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export default function AdminOverviewPage() {
  const [state, setState] = useState<OverviewState>({ status: "loading" });

  const load = useCallback(() => {
    let cancelled = false;
    (async () => {
      try {
        const [providers, plans, users, models, orders, auditPage, genTasks, llmRecent, requestLogs] =
          await Promise.all([
            listProviders(),
            listPlans(),
            listUsers(""),
            listModels(),
            listOrders({ page: 1, size: 20 }),
            listAuditLogs({ days: 14, size: 100, page: 1 }),
            listGenerationTasks({ limit: 50 }).then((page) => page.items).catch(() => [] as GenerationTaskRow[]),
            listLlmUsageRecent({ page: 1, size: 50 }).catch(() => ({ items: [], total: 0, page: 1, size: 50 })),
            listRequestLogs({ page: 1, size: 50 }).catch(() => ({ items: [], total: 0, page: 1, size: 50 })),
          ]);
        // Pull a 2nd page so the daily chart isn't silently truncated (cap 200).
        let auditEvents = auditPage.items;
        if (auditPage.items.length === 100 && auditPage.total > 100) {
          try {
            const p2 = await listAuditLogs({ days: 14, size: 100, page: 2 });
            auditEvents = auditEvents.concat(p2.items);
          } catch {
            /* keep first page only */
          }
        }
        if (cancelled) return;
        setState({
          status: "ok",
          providers,
          plans,
          users,
          models,
          orders: orders.items,
          ordersTotal: orders.total,
          auditEvents,
          auditTotal14d: auditPage.total,
          genTasks,
          llmRecent,
          requestLogs,
        });
      } catch (err: unknown) {
        if (cancelled) return;
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "加载失败，请刷新重试。",
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => load(), [load]);

  if (state.status === "loading") {
    return (
      <div className="p-4 lg:p-6">
        <AdminPageHeader title="概览" description="库存与活动的运营快照。" />
        <div className="mt-5 grid divide-y divide-border/60 border-y border-border/60 sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="px-4 py-3.5 first:pl-0">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-2 h-6 w-20" />
              <Skeleton className="mt-2 h-3 w-24" />
            </div>
          ))}
        </div>
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="border-t border-border/60 pt-4">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-3 h-52 w-full" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="p-4 lg:p-6">
        <AdminPageHeader title="概览" />
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span className="flex-1">{state.message}</span>
          <Button variant="outline" size="xs" onClick={() => load()}>
            重试
          </Button>
        </div>
      </div>
    );
  }

  const enabledProviders = state.providers.filter((p) => p.enabled).length;
  const enabledPlans = state.plans.filter((p) => p.enabled).length;
  const enabledModels = state.models.filter((m) => m.enabled).length;
  const paidOrders = state.orders.filter((o) => o.status === "paid").length;
  const sevenDaysAgo = Date.now() - SEVEN_DAYS_MS;
  const newUsers7d = state.users.filter(
    (u) => u.createdAt && new Date(u.createdAt).getTime() >= sevenDaysAgo,
  ).length;

  // ponytail: listOrders(1,20) is a capped window, not a global total — label says so.
  const inventory = [
    { label: "Provider", value: state.providers.length, sub: `${enabledProviders} 个启用`, href: "/admin/providers" },
    { label: "订阅套餐", value: state.plans.length, sub: `${enabledPlans} 个启用`, href: "/admin/plans" },
    { label: "用户", value: state.users.length, sub: "账号总数", href: "/admin/users" },
    { label: "可用模型", value: state.models.length, sub: `${enabledModels} 个启用`, href: "/admin/models" },
  ];
  const activity = [
    { label: "近 14 天审计", value: state.auditTotal14d, sub: "条事件", href: "/admin/logs" },
    { label: "近 7 天新增用户", value: newUsers7d, sub: "人", href: "/admin/users" },
    { label: "支付订单", value: state.ordersTotal, sub: `近 20 笔中 ${paidOrders} 笔已支付`, href: "/admin/recharge" },
  ];
  const activeGen = state.genTasks.filter((t) => ["queued", "submitted", "running"].includes(t.status)).length;
  const llmErrors = state.llmRecent.items.filter((i) => i.status && i.status !== "ok").length;
  const reqErrors = state.requestLogs.items.filter((i) => i.status >= 400).length;
  const observability = [
    { label: "生成任务", value: state.genTasks.length, sub: `${activeGen} 个进行中`, href: "/admin/generation-tasks" },
    { label: "LLM 最近调用", value: state.llmRecent.items.length, sub: `${llmErrors} 条异常`, href: "/admin/usage" },
    { label: "请求日志样本", value: state.requestLogs.items.length, sub: `${reqErrors} 条 ≥400`, href: "/admin/requests" },
  ];

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader title="概览" description="库存与活动的运营快照。" />

      <StatGroup title="库存">
        {inventory.map((c) => (
          <StatCard key={c.href + c.label} {...c} />
        ))}
      </StatGroup>

      <StatGroup title="活动">
        {activity.map((c) => (
          <StatCard key={c.href + c.label} {...c} />
        ))}
      </StatGroup>

      <StatGroup title="运行与观测" cols={3}>
        {observability.map((c) => (
          <StatCard key={c.href + c.label} {...c} />
        ))}
      </StatGroup>

      <div className="mt-8">
        <h2 className="text-xs font-semibold text-muted-foreground">趋势</h2>
        <div className="mt-3 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="border-t border-border/60 pt-4">
            <p className="text-xs text-muted-foreground">近 30 天新增用户（按日）</p>
            <div className="mt-2">
              <NewUsersChart users={state.users} />
            </div>
          </div>
          <div className="border-t border-border/60 pt-4">
            <p className="text-xs text-muted-foreground">审计活动（近 14 天，按日）</p>
            <div className="mt-2">
              <AuditActivityChart events={state.auditEvents} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatGroup({ title, children, cols = 4 }: { title: string; children: React.ReactNode; cols?: 3 | 4 }) {
  return (
    <section className="mt-6">
      <h2 className="text-xs font-semibold text-muted-foreground">{title}</h2>
      <div className={`mt-2 grid divide-y divide-border/60 border-y border-border/60 sm:grid-cols-2 sm:divide-x sm:divide-y-0 ${cols === 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
        {children}
      </div>
    </section>
  );
}

function StatCard({
  label,
  value,
  sub,
  href,
}: {
  label: string;
  value: number;
  sub: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="block px-4 py-3.5 transition-colors first:sm:pl-0 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-foreground">{value}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>
    </Link>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  Boxes,
  CreditCard,
  Megaphone,
  ScrollText,
  Server,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";

import {
  listAnnouncements,
  listAuditLogs,
  listModels,
  listOrders,
  listPlans,
  listProviders,
  listUsers,
  type AnnouncementRow,
  type AuditLogRow,
  type ModelRow,
  type OrderRow,
  type PlanRow,
  type ProviderRow,
  type UserSummaryRow,
} from "@/lib/zhiying/admin/client";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { UserGrowthChart } from "./_components/user-growth-chart";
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
      announcements: AnnouncementRow[];
      orders: OrderRow[];
      auditEvents: AuditLogRow[];
      auditTotal14d: number;
    };

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export default function AdminOverviewPage() {
  const [state, setState] = useState<OverviewState>({ status: "loading" });

  const load = useCallback(() => {
    let cancelled = false;
    Promise.all([
      listProviders(),
      listPlans(),
      listUsers(""),
      listModels(),
      listAnnouncements(),
      listOrders(1, 20),
      listAuditLogs({ days: 14, size: 100, page: 1 }),
    ])
      .then(
        ([
          providers,
          plans,
          users,
          models,
          announcements,
          orders,
          auditPage,
        ]) => {
          if (cancelled) return;
          setState({
            status: "ok",
            providers,
            plans,
            users,
            models,
            announcements,
            orders,
            auditEvents: auditPage.items,
            auditTotal14d: auditPage.total,
          });
        },
      )
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "加载失败，请刷新重试。",
        });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => load(), [load]);

  if (state.status === "loading") {
    return (
      <div className="p-6">
        <p className="text-xs text-muted-foreground">
          Provider、套餐、用户、订单与审计的运营快照。
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Card key={i}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="size-8 rounded-md" />
                </div>
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-3 w-24" />
              </CardHeader>
            </Card>
          ))}
        </div>
        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <Card key={i}>
              <CardHeader>
                <Skeleton className="h-3 w-24" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-56 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="p-6">
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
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
  const enabledAnnouncements = state.announcements.filter(
    (a) => a.enabled,
  ).length;
  const paidOrders = state.orders.filter((o) => o.status === "paid").length;
  const sevenDaysAgo = Date.now() - SEVEN_DAYS_MS;
  const newUsers7d = state.users.filter(
    (u) => u.createdAt && new Date(u.createdAt).getTime() >= sevenDaysAgo,
  ).length;

  // ponytail: listOrders(1,20) is a capped window, not a global total — label says so.
  const cards = [
    {
      label: "Provider",
      value: state.providers.length,
      sub: `${enabledProviders} 个启用`,
      href: "/admin/providers",
      icon: Server,
    },
    {
      label: "订阅套餐",
      value: state.plans.length,
      sub: `${enabledPlans} 个启用`,
      href: "/admin/plans",
      icon: CreditCard,
    },
    {
      label: "用户",
      value: state.users.length,
      sub: `${newUsers7d} 近 7 天新增`,
      href: "/admin/users",
      icon: Users,
    },
    {
      label: "可用模型",
      value: state.models.length,
      sub: `${enabledModels} 个启用`,
      href: "/admin/models",
      icon: Boxes,
    },
    {
      label: "公告",
      value: state.announcements.length,
      sub: `${enabledAnnouncements} 个启用`,
      href: "/admin/announcements",
      icon: Megaphone,
    },
    {
      label: "近 20 笔订单",
      value: state.orders.length,
      sub: `其中 ${paidOrders} 笔已支付`,
      href: "/admin/recharge",
      icon: Wallet,
    },
    {
      label: "近 14 天审计",
      value: state.auditTotal14d,
      sub: "条事件",
      href: "/admin/logs",
      icon: ScrollText,
    },
    {
      label: "近 7 天新增用户",
      value: newUsers7d,
      sub: "人",
      href: "/admin/users",
      icon: UserPlus,
    },
  ];

  const providerTotal = Math.max(state.providers.length, 1);
  const planTotal = Math.max(state.plans.length, 1);

  return (
    <div className="p-6">
      <p className="text-xs text-muted-foreground">
        Provider、套餐、用户、订单与审计的运营快照。
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.href + card.label} href={card.href} className="block">
              <Card className="h-full cursor-pointer transition-colors hover:bg-muted active:bg-accent">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardDescription>{card.label}</CardDescription>
                    <span className="grid size-8 place-items-center rounded-md bg-background text-foreground">
                      <Icon className="size-4" />
                    </span>
                  </div>
                  <CardTitle className="text-2xl font-black text-foreground">
                    {card.value}
                  </CardTitle>
                  <CardDescription>{card.sub}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          );
        })}
      </div>

      <div className="mt-8">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-muted-foreground">
          <Activity className="size-4" />
          趋势
        </h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardDescription>用户增长（累计）</CardDescription>
            </CardHeader>
            <CardContent>
              <UserGrowthChart users={state.users} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardDescription>审计活动（近 14 天，按日）</CardDescription>
            </CardHeader>
            <CardContent>
              <AuditActivityChart events={state.auditEvents} />
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-8">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-muted-foreground">
          <Activity className="size-4" />
          状态分布
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <BarCard
            title="Provider"
            items={[
              { label: "启用", value: enabledProviders, barClassName: "bg-chart-1" },
              {
                label: "停用",
                value: state.providers.length - enabledProviders,
                barClassName: "bg-chart-2",
              },
            ]}
            total={providerTotal}
          />
          <BarCard
            title="套餐"
            items={[
              { label: "启用", value: enabledPlans, barClassName: "bg-chart-1" },
              {
                label: "停用",
                value: state.plans.length - enabledPlans,
                barClassName: "bg-chart-2",
              },
            ]}
            total={planTotal}
          />
        </div>
      </div>
    </div>
  );
}

function BarCard({
  title,
  items,
  total,
}: {
  title: string;
  items: Array<{ label: string; value: number; barClassName: string }>;
  total: number;
}) {
  return (
    <Card>
      <CardHeader>
        <CardDescription className="text-xs">{title}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex h-36 items-end gap-4">
          {items.map((item) => {
            // value 0 -> 0% height (no visible bar); no min-height floor.
            const pct = Math.round((item.value / total) * 100);
            return (
              <div key={item.label} className="flex flex-1 flex-col items-center">
                <div
                  className={cn("w-full max-w-[64px] rounded-t", item.barClassName)}
                  style={{ height: `${pct}%` }}
                />
                <div className="mt-2 text-[10px] text-muted-foreground">
                  {item.label}
                </div>
                <div className="text-xs font-black text-foreground">{item.value}</div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CreditCard,
  LoaderCircle,
  Server,
  Users,
} from "lucide-react";

import {
  listPlans,
  listProviders,
  type ProviderRow,
} from "@/lib/zhiying/admin/client";
import type { PlanRow } from "@/lib/zhiying/billing/types";

type OverviewState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ok";
      providers: ProviderRow[];
      plans: PlanRow[];
    };

export default function AdminOverviewPage() {
  const [state, setState] = useState<OverviewState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    Promise.all([listProviders(), listPlans()])
      .then(([providers, plans]) => {
        if (cancelled) return;
        setState({ status: "ok", providers, plans });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg =
          err instanceof Error ? err.message : "加载失败，请刷新重试。";
        setState({ status: "error", message: msg });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === "loading") {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <LoaderCircle className="size-5 animate-spin text-[#858a93]" />
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="p-6">
        <div className="flex items-start gap-2 rounded-lg border border-[#5a3530] bg-[#2a1512] px-3.5 py-3 text-xs text-[#e8a09a]">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {state.message}
        </div>
      </div>
    );
  }

  const enabledProviders = state.providers.filter((p) => p.enabled).length;
  const enabledPlans = state.plans.filter((p) => p.enabled).length;

  const cards = [
    {
      label: "Provider 总数",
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
      label: "用户积分管理",
      value: "—",
      sub: "搜索用户并充值",
      href: "/admin/users",
      icon: Users,
    },
  ];

  return (
    <div className="p-6">
      <h1 className="text-lg font-black tracking-[-0.04em] text-[#f1f1f2]">
        管理台概览
      </h1>
      <p className="mt-1 text-xs text-[#858a93]">
        管理 Provider、订阅套餐和用户积分。
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.href}
              href={card.href}
              className="rounded-xl border border-[#2a2c30] bg-[#202225] p-4 transition hover:border-[#555a63] hover:bg-[#272a2e]"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#858a93]">
                  {card.label}
                </span>
                <span className="grid size-8 place-items-center rounded-md bg-[#18191b] text-[#c7cad0]">
                  <Icon className="size-4" />
                </span>
              </div>
              <div className="mt-3 text-2xl font-black text-[#f1f1f2]">
                {card.value}
              </div>
              <div className="mt-1 text-[11px] text-[#777c85]">{card.sub}</div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

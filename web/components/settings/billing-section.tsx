"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Coins, LoaderCircle } from "lucide-react";

import { BalanceBadge } from "@/components/billing/balance-badge";
import { Button } from "@/components/ui/button";
import { RechargeDialog } from "@/components/settings/recharge-dialog";
import { getBalance, getHistory } from "@/lib/zhiying/billing/client";
import type { BalanceResponse, LedgerRow } from "@/lib/zhiying/billing/types";

const LEDGER_TYPE_LABEL: Record<string, string> = {
  freeze: "冻结",
  settle: "结算",
  refund: "退款",
  grant: "充值",
};

const HISTORY_LIMIT = 10;

type BillingState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; balance: BalanceResponse; rows: LedgerRow[] };

export function BillingSection() {
  const [state, setState] = useState<BillingState>({ status: "loading" });
  const [showRecharge, setShowRecharge] = useState(false);

  const load = useCallback(() => {
    setState({ status: "loading" });
    Promise.all([getBalance(), getHistory(HISTORY_LIMIT)])
      .then(([balance, rows]) => setState({ status: "ok", balance, rows }))
      .catch((err: unknown) => {
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "加载积分信息失败。",
        });
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section aria-labelledby="billing-heading" className="pb-8 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Coins className="size-4 text-ink-muted" />
            <h2 id="billing-heading" className="text-base font-bold tracking-tight">积分与套餐</h2>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
            生成调用按模型单价扣除积分；使用自有凭据（BYOK）的平台不计积分。
          </p>
        </div>
        {state.status === "ok" ? (
          <div className="flex items-center gap-3">
            <span className="sr-only">当前余额</span>
            <BalanceBadge balance={state.balance.balance} plan={state.balance.plan} />
            <Button size="sm" variant="outline" onClick={() => setShowRecharge(true)}>
              充值
            </Button>
          </div>
        ) : null}
      </div>

      {state.status === "loading" ? (
        <div className="mt-5 flex items-center gap-2 border-y border-line-soft py-5 text-xs text-ink-muted">
          <LoaderCircle className="size-4 animate-spin" /> 加载中…
        </div>
      ) : null}
      {state.status === "error" ? (
        <div role="alert" className="mt-5 flex items-center justify-between gap-3 border-y border-destructive/30 py-4 text-xs text-destructive">
          <span className="inline-flex items-start gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {state.message}
          </span>
          <Button variant="outline" size="sm" onClick={load}>重试</Button>
        </div>
      ) : null}
      {state.status === "ok" ? (
        <>
          <RechargeDialog
            open={showRecharge}
            onOpenChange={setShowRecharge}
            onPaid={load}
          />

          <div className="mt-5 border-y border-line-soft">
            {state.rows.length === 0 ? (
              <p className="py-5 text-xs text-ink-muted">暂无积分流水。</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {state.rows.map((row) => (
                  <li key={row.id} className="flex items-center gap-3 px-2 py-3 transition-colors hover:bg-surface-hover/40">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold">
                          {LEDGER_TYPE_LABEL[row.type] ?? row.type}
                        </span>
                        <span
                          className={
                            row.amount > 0
                              ? "text-xs font-semibold tabular-nums text-accent-success"
                              : "text-xs font-semibold tabular-nums text-ink"
                          }
                        >
                          {row.amount > 0 ? `+${row.amount}` : row.amount}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                        {row.note?.trim() ? row.note : "—"} · 余额 {row.balanceAfter}
                      </p>
                    </div>
                    <time className="shrink-0 text-[11px] tabular-nums text-ink-muted">
                      {row.createdAt ? new Date(row.createdAt).toLocaleString("zh-CN") : "—"}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}

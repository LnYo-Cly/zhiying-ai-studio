"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ExternalLink, LoaderCircle } from "lucide-react";

import { checkout, getPlans, listMyOrders } from "@/lib/zhiying/billing/client";
import type { PlanRow } from "@/lib/zhiying/billing/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";

const POLL_INTERVAL_MS = 3000;
const POLL_TIMEOUT_MS = 3 * 60 * 1000;

type Phase =
  | { kind: "loading" }
  | { kind: "pick"; plans: PlanRow[] }
  | { kind: "creating"; plan: PlanRow }
  | { kind: "waiting"; orderId: string; payUrl: string; amountCents: number; credits: number }
  | { kind: "paid"; credits: number }
  | { kind: "failed"; orderId: string }
  | { kind: "error"; message: string };

/** 用户侧积分充值：套餐选择 → 网关下单 → 新窗口支付 → 轮询入账。 */
export function RechargeDialog({
  open,
  onOpenChange,
  onPaid,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onPaid?: () => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [plansError, setPlansError] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const openRef = useRef(open);

  useEffect(() => {
    openRef.current = open;
    if (!open) return;
    let cancelled = false;
    setPhase({ kind: "loading" });
    setPlansError("");
    getPlans()
      .then((plans) => {
        if (cancelled) return;
        setPhase({ kind: "pick", plans: plans.filter((p) => p.enabled) });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPhase({ kind: "pick", plans: [] });
        setPlansError(err instanceof Error ? err.message : "加载套餐失败。");
      });
    return () => {
      cancelled = true;
      openRef.current = false;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [open]);

  const pollUntilSettled = useCallback((orderId: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const deadline = Date.now() + POLL_TIMEOUT_MS;

    const tick = async (): Promise<void> => {
      while (!controller.signal.aborted && Date.now() < deadline) {
        try {
          const orders = await listMyOrders(1, 10, controller.signal);
          if (controller.signal.aborted || !openRef.current) return;
          const order = orders.find((o) => o.id === orderId);
          if (order?.status === "paid") {
            setPhase({ kind: "paid", credits: order.credits });
            toast.add({ title: `已入账 ${order.credits} 积分`, type: "success" });
            onPaid?.();
            return;
          }
          if (order && (order.status === "failed" || order.status === "closed")) {
            setPhase({ kind: "failed", orderId });
            return;
          }
        } catch {
          if (controller.signal.aborted || !openRef.current) return;
          // 单次轮询失败不中断，下个周期重试
        }
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      }
      if (!controller.signal.aborted && openRef.current) {
        setPhase({ kind: "error", message: "等待支付确认超时，如已完成付款请刷新积分余额。" });
      }
    };
    void tick();
  }, [onPaid]);

  async function handlePick(plan: PlanRow) {
    setPhase({ kind: "creating", plan });
    try {
      const res = await checkout(plan.id);
      if (!openRef.current) return;
      if (res.gatewayPayUrl) {
        window.open(res.gatewayPayUrl, "_blank", "noopener");
      }
      setPhase({
        kind: "waiting",
        orderId: res.id,
        payUrl: res.gatewayPayUrl,
        amountCents: res.amountCents,
        credits: res.credits,
      });
      pollUntilSettled(res.id);
    } catch (err: unknown) {
      if (!openRef.current) return;
      setPhase({ kind: "error", message: err instanceof Error ? err.message : "下单失败，请重试。" });
    }
  }

  function reset() {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase({ kind: "loading" });
    setPlansError("");
    getPlans()
      .then((plans) => {
        if (!openRef.current) return;
        setPhase({ kind: "pick", plans: plans.filter((p) => p.enabled) });
      })
      .catch((err: unknown) => {
        if (!openRef.current) return;
        setPhase({ kind: "pick", plans: [] });
        setPlansError(err instanceof Error ? err.message : "加载套餐失败。");
      });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>积分充值</DialogTitle>
          <DialogDescription>选择套餐后跳转支付，入账自动到账。</DialogDescription>
        </DialogHeader>

        {phase.kind === "loading" ? (
          <div role="status" className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" />
            正在加载可购套餐…
          </div>
        ) : null}

        {phase.kind === "pick" ? (
          plansError ? (
            <div role="alert" className="flex items-start gap-2 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {plansError}
            </div>
          ) : phase.plans.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">暂无可购买套餐。</p>
          ) : (
            <ul className="divide-y divide-line-soft border-y border-line-soft">
              {phase.plans.map((plan) => (
                <li key={plan.id}>
                  <button
                    type="button"
                    onClick={() => handlePick(plan)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-3 text-left transition-colors hover:bg-surface-hover/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
                  >
                    <div>
                      <div className="text-sm font-bold text-ink">{plan.name}</div>
                      <div className="text-xs text-ink-muted">
                        {plan.creditsMonthly} 积分 / 月
                      </div>
                    </div>
                    <span className="text-sm font-bold tabular-nums text-ink">
                      ¥{(plan.priceCents / 100).toFixed(2)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : null}

        {phase.kind === "creating" ? (
          <div role="status" className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" />
            正在创建订单（{phase.plan.name}）…
          </div>
        ) : null}

        {phase.kind === "waiting" ? (
          <div className="space-y-3">
            <div role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
              等待支付入账（{phase.credits} 积分 · ¥{(phase.amountCents / 100).toFixed(2)}）
            </div>
            {phase.payUrl ? (
              <p className="text-xs text-muted-foreground">
                已在新窗口打开支付页面；若未打开，
                <a
                  href={phase.payUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 underline"
                >
                  点此前往支付
                  <ExternalLink className="size-3" />
                </a>
                。
              </p>
            ) : null}
            <p className="font-mono text-[11px] text-muted-foreground">订单 {phase.orderId}</p>
            <Button variant="outline" size="sm" onClick={reset}>
              重新选择套餐
            </Button>
          </div>
        ) : null}

        {phase.kind === "paid" ? (
          <div role="status" className="flex items-center gap-2 py-4 text-sm">
            <CheckCircle2 className="size-4 text-accent-success" />
            充值成功，{phase.credits} 积分已入账。
          </div>
        ) : null}

        {phase.kind === "failed" ? (
          <div className="space-y-3">
            <div role="alert" className="flex items-start gap-2 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              订单 {phase.orderId} 未支付成功（已关闭或失败）。
            </div>
            <Button variant="outline" size="sm" onClick={reset}>
              重新充值
            </Button>
          </div>
        ) : null}

        {phase.kind === "error" ? (
          <div className="space-y-3">
            <div role="alert" className="flex items-start gap-2 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {phase.message}
            </div>
            <Button variant="outline" size="sm" onClick={reset}>
              重试
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

import { api } from "@/lib/auth/auth-client";
import type { BalanceResponse, LedgerRow, PlanRow } from "./types";

/** 获取当前用户积分余额与订阅计划 */
export function getBalance() {
  return api<BalanceResponse>("/api/v1/billing/balance");
}

/** 获取账变流水（默认最近 50 条） */
export function getHistory(limit = 50) {
  return api<LedgerRow[]>(
    `/api/v1/billing/history?limit=${encodeURIComponent(limit)}`,
  );
}

/** 获取可选订阅计划列表 */
export function getPlans() {
  return api<PlanRow[]>("/api/v1/billing/plans");
}

/** POST /api/v1/billing/checkout → 订单 + 网关支付链接 */
export type CheckoutResponse = {
  id: string;
  gatewayPayUrl: string;
  amountCents: number;
  credits: number;
  status: string;
};

export function checkout(planId: string, signal?: AbortSignal) {
  return api<CheckoutResponse>("/api/v1/billing/checkout", {
    method: "POST",
    body: { planId },
    signal,
  });
}

/** GET /api/v1/billing/orders 当前用户订单（充值轮询用） */
export type MyOrderRow = {
  id: string;
  status: string;
  credits: number;
  amountCents: number;
  gatewayPayUrl?: string;
  createdAt: string;
};

export function listMyOrders(page = 1, size = 10, signal?: AbortSignal) {
  return api<MyOrderRow[]>(
    `/api/v1/billing/orders?page=${encodeURIComponent(page)}&size=${encodeURIComponent(size)}`,
    { signal },
  );
}

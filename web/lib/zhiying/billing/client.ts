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

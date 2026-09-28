/**
 * Billing API 类型定义。
 * 与后端 /api/v1/billing/* 契约对齐，字段名须保持一致。
 */

/** GET /api/v1/billing/balance 响应 */
export type BalanceResponse = {
  balance: number;
  plan: string;
};

/** 账变流水行 —— GET /api/v1/billing/history */
export type LedgerRow = {
  id: string;
  userId: string;
  type: string;
  amount: number;
  balanceAfter: number;
  refType?: string | null;
  refId?: string | null;
  note?: string | null;
  createdAt: string;
};

/** 订阅计划行 —— GET /api/v1/billing/plans */
export type PlanRow = {
  id: string;
  name: string;
  priceCents: number;
  creditsMonthly: number;
  modelTier: string;
  maxConcurrentGen: number;
  enabled: boolean;
  sortOrder: number;
  /** plan→feature 门（entitlements-v1）；旧行/旧响应可能缺省。 */
  entitlements?: Record<string, boolean>;
};

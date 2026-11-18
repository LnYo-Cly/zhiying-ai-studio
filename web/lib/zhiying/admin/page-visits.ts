import { api } from "@/lib/auth/auth-client";

/** 日 × 路由分组的匿名 PV 明细（无任何个人数据）。 */
export type PageVisitDaily = {
  day: string;
  routeGroup: string;
  pvCount: number;
};

/** GET /api/v1/admin/telemetry/page-views */
export type PageVisitSummary = {
  days: number;
  from: string;
  to: string;
  totalPv: number;
  todayPv: number;
  yesterdayPv: number;
  daily: PageVisitDaily[];
};

export function getPageVisitSummary(days = 14) {
  return api<PageVisitSummary>(
    `/api/v1/admin/telemetry/page-views?days=${encodeURIComponent(days)}`,
  );
}

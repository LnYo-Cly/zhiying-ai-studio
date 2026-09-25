import { api } from "@/lib/auth/auth-client";

/**
 * plan→feature 门（契约 harness/standards/contracts/entitlements-v1.md）。
 * 旗标真源是后端 billing_subscription_plan.entitlements jsonb；
 * 前端据此隐藏/禁用入口，权威拒绝仍是各写端点 403 entitlement_denied。
 */

export type EntitlementFlags = Record<string, boolean>;

export type EntitlementsResponse = {
  entitlements: EntitlementFlags;
};

export const ENTITLEMENT_BYOK = "byok_enabled";
export const ENTITLEMENT_TRANSCRIPTION = "transcription_enabled";
export const ENTITLEMENT_DIRECTOR_BOX = "director_box_enabled";

/** 已知旗标清单——admin plans 编辑表单与展示共用；新旗标先在此登记。 */
export const ENTITLEMENT_FLAG_DEFS: ReadonlyArray<{ key: string; label: string }> = [
  { key: ENTITLEMENT_BYOK, label: "自有密钥（BYOK）" },
  { key: ENTITLEMENT_TRANSCRIPTION, label: "语音转写" },
  { key: ENTITLEMENT_DIRECTOR_BOX, label: "3D-BOX 导演台" },
];

/** 新建 plan 表单默认：推广期全开（与 V58 迁移回填、dec_61749EF5 一致）。 */
export const DEFAULT_PLAN_ENTITLEMENTS: EntitlementFlags = Object.fromEntries(
  ENTITLEMENT_FLAG_DEFS.map((flag) => [flag.key, true]),
);

/** 与后端 resolver 同语义：只有显式 true 放行，缺键/false/未取到都算未开放。 */
export function isEntitled(flags: EntitlementFlags | null | undefined, key: string) {
  return flags?.[key] === true;
}

// 会话内共享一次拉取：settings/时间线/导演台多处消费，各自 fetch 会重复请求。
// 失败清空缓存以便下次重试；旗标变化（升级套餐/admin 调整）刷新页面后生效。
let cached: Promise<EntitlementsResponse> | null = null;

export function fetchEntitlements() {
  if (!cached) {
    cached = api<EntitlementsResponse>("/api/v1/me/entitlements");
    cached.catch(() => {
      cached = null;
    });
  }
  return cached;
}

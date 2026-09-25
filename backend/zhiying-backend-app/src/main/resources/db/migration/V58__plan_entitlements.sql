-- Plan-level feature entitlements（契约 harness/standards/contracts/entitlements-v1.md）。
-- billing_subscription_plan.entitlements 为 jsonb 旗标映射（键见 EntitlementFlag）；
-- 缺键/非 true 值由 resolver 判为未开放。
-- 推广期平价回填（dec_61749EF5 免费档限时开放决策）：现存所有 plan 三旗标全置 true，
-- 不破坏「免费档全开」过渡态；后续收档经 admin plans 页逐 plan 关旗标。
alter table billing_subscription_plan
    add column if not exists entitlements jsonb not null default '{}'::jsonb;

update billing_subscription_plan
set entitlements = '{"byok_enabled":true,"transcription_enabled":true,"director_box_enabled":true}'::jsonb
where entitlements = '{}'::jsonb;

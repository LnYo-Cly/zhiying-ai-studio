package io.github.lnyocly.zhiying.domain.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.SubscriptionEntity;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public interface SubscriptionRepository {
    List<PlanEntity> listEnabledPlans();
    List<PlanEntity> listAllPlans();
    PlanEntity findPlanById(String id);
    int upsertPlan(String id, String name, int priceCents, int creditsMonthly,
                   String modelTier, int maxConcurrentGen, boolean enabled, int sortOrder,
                   Map<String, Boolean> entitlements, Instant now);
    SubscriptionEntity findUserSubscription(String userId);
    int upsertSubscription(String userId, String planId, Instant expiresAt, Instant now);

    /**
     * 用户生效套餐：active 订阅 → 启用套餐 → "free" 兜底。
     * entitlement 旗标与 modelTier 判定共用此解析，保证两处语义同源。
     */
    default PlanEntity effectivePlan(String userId) {
        SubscriptionEntity subscription = findUserSubscription(userId);
        if (subscription != null && "active".equals(subscription.getStatus())) {
            PlanEntity plan = findPlanById(subscription.getPlanId());
            if (plan != null && plan.isEnabled()) return plan;
        }
        return findPlanById("free");
    }
}

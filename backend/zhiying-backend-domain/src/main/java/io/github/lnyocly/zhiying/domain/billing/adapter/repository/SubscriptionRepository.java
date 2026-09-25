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
}

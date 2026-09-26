package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.SubscriptionRepository;
import io.github.lnyocly.zhiying.domain.billing.model.EntitlementFlag;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.SubscriptionEntity;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * entitlements-v1 消费侧查询口：生效套餐（active 订阅 → plan → free 兜底）的
 * jsonb 旗标判定——显式 true 放行，缺键/非 true/套餐缺失 fail-closed。
 */
class EntitlementPortAdapterTest {

    private final FakeSubscriptions subscriptions = new FakeSubscriptions();
    private final EntitlementPortAdapter port = new EntitlementPortAdapter(subscriptions);

    @Test
    void entitledWhenActiveSubscriptionPlanHasFlagTrue() {
        subscriptions.addPlan(plan("pro", Map.of("byok_enabled", true), true));
        subscriptions.addSubscription(subscription("u1", "pro", "active"));

        assertTrue(port.hasEntitlement("u1", EntitlementFlag.BYOK_ENABLED));
    }

    @Test
    void deniedWhenFlagFalseOrMissing() {
        subscriptions.addPlan(plan("pro", Map.of("byok_enabled", false), true));
        subscriptions.addPlan(plan("basic", Map.of("transcription_enabled", true), true));
        subscriptions.addSubscription(subscription("u1", "pro", "active"));
        subscriptions.addSubscription(subscription("u2", "basic", "active"));

        assertFalse(port.hasEntitlement("u1", EntitlementFlag.BYOK_ENABLED));
        assertFalse(port.hasEntitlement("u2", EntitlementFlag.BYOK_ENABLED));
    }

    @Test
    void fallsBackToFreePlanWithoutActiveSubscription() {
        subscriptions.addPlan(plan("free", Map.of("byok_enabled", true), true));
        // 无订阅行
        assertTrue(port.hasEntitlement("u1", EntitlementFlag.BYOK_ENABLED));
        // 订阅非 active
        subscriptions.addSubscription(subscription("u2", "pro", "canceled"));
        assertTrue(port.hasEntitlement("u2", EntitlementFlag.BYOK_ENABLED));
    }

    @Test
    void disabledSubscribedPlanFallsBackToFree() {
        subscriptions.addPlan(plan("pro", Map.of("byok_enabled", true), false));
        subscriptions.addPlan(plan("free", Map.of(), true));
        subscriptions.addSubscription(subscription("u1", "pro", "active"));

        assertFalse(port.hasEntitlement("u1", EntitlementFlag.BYOK_ENABLED));
    }

    @Test
    void nullOrBlankInputIsDenied() {
        assertFalse(port.hasEntitlement(null, EntitlementFlag.BYOK_ENABLED));
        assertFalse(port.hasEntitlement(" ", EntitlementFlag.BYOK_ENABLED));
        assertFalse(port.hasEntitlement("u1", null));
    }

    private static PlanEntity plan(String id, Map<String, Boolean> entitlements, boolean enabled) {
        PlanEntity plan = new PlanEntity();
        plan.setId(id);
        plan.setEnabled(enabled);
        plan.setEntitlements(entitlements);
        return plan;
    }

    private static SubscriptionEntity subscription(String userId, String planId, String status) {
        SubscriptionEntity entity = new SubscriptionEntity();
        entity.setUserId(userId);
        entity.setPlanId(planId);
        entity.setStatus(status);
        return entity;
    }

    private static final class FakeSubscriptions implements SubscriptionRepository {
        private final Map<String, PlanEntity> plans = new HashMap<>();
        private final Map<String, SubscriptionEntity> subs = new HashMap<>();

        void addPlan(PlanEntity plan) { plans.put(plan.getId(), plan); }
        void addSubscription(SubscriptionEntity entity) { subs.put(entity.getUserId(), entity); }

        public List<PlanEntity> listEnabledPlans() { return List.of(); }
        public List<PlanEntity> listAllPlans() { return List.of(); }
        public PlanEntity findPlanById(String id) { return plans.get(id); }
        public int upsertPlan(String id, String name, int priceCents, int creditsMonthly,
                              String modelTier, int maxConcurrentGen, boolean enabled, int sortOrder,
                              Map<String, Boolean> entitlements, Instant now) { return 0; }
        public SubscriptionEntity findUserSubscription(String userId) { return subs.get(userId); }
        public int upsertSubscription(String userId, String planId, Instant expiresAt, Instant now) { return 0; }
    }
}

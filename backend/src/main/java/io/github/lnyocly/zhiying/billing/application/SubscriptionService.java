package io.github.lnyocly.zhiying.billing.application;

import io.github.lnyocly.zhiying.billing.persistence.*;
import io.github.lnyocly.zhiying.common.api.ApiProblem;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;

/**
 * Subscription plan tiers and model access gating.
 *
 * <p>Tier hierarchy: free < basic < standard < premium. A model with {@code min_model_tier=standard}
 * requires at least a standard subscription. The tier ordering is hard-coded because the DB CHECK
 * constraint already validates the values — adding a tier means a migration anyway.
 */
@Service
public class SubscriptionService {

    private static final List<String> TIER_ORDER = List.of("free", "basic", "standard", "premium");

    private final SubscriptionMapper subscriptionMapper;

    public SubscriptionService(SubscriptionMapper subscriptionMapper) {
        this.subscriptionMapper = subscriptionMapper;
    }

    public List<PlanRow> listEnabledPlans() {
        return subscriptionMapper.listEnabledPlans();
    }

    public List<PlanRow> listAllPlans() {
        return subscriptionMapper.listAllPlans();
    }

    public PlanRow findPlan(String planId) {
        return subscriptionMapper.findPlanById(planId);
    }

    public void savePlan(PlanRow plan) {
        subscriptionMapper.upsertPlan(plan.getId(), plan.getName(), plan.getPriceCents(),
                plan.getCreditsMonthly(), plan.getModelTier(), plan.getMaxConcurrentGen(),
                plan.isEnabled(), plan.getSortOrder(), Instant.now());
    }

    /** The user's current plan, or the free plan if they have none. */
    public PlanRow userPlan(String userId) {
        SubscriptionRow sub = subscriptionMapper.findUserSubscription(userId);
        if (sub != null && "active".equals(sub.getStatus())) {
            PlanRow plan = subscriptionMapper.findPlanById(sub.getPlanId());
            if (plan != null && plan.isEnabled()) return plan;
        }
        return subscriptionMapper.findPlanById("free");
    }

    /** Assign or upgrade a user's subscription. */
    public void assignPlan(String userId, String planId) {
        PlanRow plan = subscriptionMapper.findPlanById(planId);
        if (plan == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "PLAN_NOT_FOUND", "unknown plan: " + planId, false);
        }
        Instant now = Instant.now();
        Instant expires = plan.getPriceCents() > 0 ? now.plus(30, java.time.temporal.ChronoUnit.DAYS) : null;
        subscriptionMapper.upsertSubscription(userId, planId, expires, now);
    }

    /**
     * Whether the user's tier meets or exceeds the model's minimum tier requirement.
     * Gate enforcement must happen server-side — never trust the client to filter.
     */
    public boolean canAccessModel(String userId, String minTier) {
        if (minTier == null || minTier.isBlank()) return true;
        String userTier = userPlan(userId).getModelTier();
        return tierRank(userTier) >= tierRank(minTier);
    }

    /** Assert access; throw MODEL_TIER_INSUFFICIENT if the user's plan is too low. */
    public void requireModelAccess(String userId, String minTier, String modelId) {
        if (!canAccessModel(userId, minTier)) {
            throw new ApiProblem(HttpStatus.FORBIDDEN, "MODEL_TIER_INSUFFICIENT",
                    modelId + " 需要 " + minTier + " 或更高订阅等级", false);
        }
    }

    private int tierRank(String tier) {
        int rank = TIER_ORDER.indexOf(tier == null ? "free" : tier.toLowerCase(java.util.Locale.ROOT));
        return rank < 0 ? 0 : rank;
    }
}

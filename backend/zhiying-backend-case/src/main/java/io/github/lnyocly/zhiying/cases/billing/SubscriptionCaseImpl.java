package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.PlanResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SavePlanRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.SubscriptionRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.SubscriptionEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;

@Service
public class SubscriptionCaseImpl implements ISubscriptionCase {
    private static final List<String> TIER_ORDER = List.of("free", "basic", "standard", "premium");
    private final SubscriptionRepository subscriptions;

    public SubscriptionCaseImpl(SubscriptionRepository subscriptions) {
        this.subscriptions = subscriptions;
    }

    public List<PlanEntity> listEnabledPlans() {
        return subscriptions.listEnabledPlans();
    }

    public List<PlanResponseDTO> listEnabledPlanResponses() {
        return listEnabledPlans().stream().map(SubscriptionCaseImpl::toResponse).toList();
    }

    public List<PlanEntity> listAllPlans() {
        return subscriptions.listAllPlans();
    }

    public List<PlanResponseDTO> listAllPlanResponses() {
        return listAllPlans().stream().map(SubscriptionCaseImpl::toResponse).toList();
    }

    public PlanEntity findPlan(String planId) {
        return subscriptions.findPlanById(planId);
    }

    public PlanResponseDTO findPlanResponse(String planId) {
        PlanEntity plan = findPlan(planId);
        return plan == null ? null : toResponse(plan);
    }

    public void savePlan(PlanEntity plan) {
        subscriptions.upsertPlan(plan.getId(), plan.getName(), plan.getPriceCents(), plan.getCreditsMonthly(),
                plan.getModelTier(), plan.getMaxConcurrentGen(), plan.isEnabled(), plan.getSortOrder(),
                plan.getEntitlements(), Instant.now());
    }

    public void savePlan(SavePlanRequestDTO request) {
        PlanEntity plan = new PlanEntity();
        plan.setId(request.id());
        plan.setName(request.name());
        plan.setPriceCents(request.priceCents());
        plan.setCreditsMonthly(request.creditsMonthly());
        plan.setModelTier(request.modelTier());
        plan.setMaxConcurrentGen(request.maxConcurrentGen());
        plan.setEnabled(request.enabled());
        plan.setSortOrder(request.sortOrder());
        // entitlements 传 null = 不改动：upsert 是全行覆盖，缺省成空集会把已配置旗标静默关成「未开放」。
        if (request.entitlements() != null) {
            plan.setEntitlements(request.entitlements());
        } else {
            PlanEntity existing = subscriptions.findPlanById(request.id());
            plan.setEntitlements(existing == null ? java.util.Map.of() : existing.getEntitlements());
        }
        savePlan(plan);
    }

    public PlanEntity userPlan(String userId) {
        SubscriptionEntity subscription = subscriptions.findUserSubscription(userId);
        if (subscription != null && "active".equals(subscription.getStatus())) {
            PlanEntity plan = subscriptions.findPlanById(subscription.getPlanId());
            if (plan != null && plan.isEnabled()) return plan;
        }
        return subscriptions.findPlanById("free");
    }

    public PlanResponseDTO userPlanResponse(String userId) {
        PlanEntity plan = userPlan(userId);
        return plan == null ? null : toResponse(plan);
    }

    public void assignPlan(String userId, String planId) {
        PlanEntity plan = subscriptions.findPlanById(planId);
        if (plan == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "PLAN_NOT_FOUND", "unknown plan: " + planId, false);
        }
        Instant now = Instant.now();
        Instant expires = plan.getPriceCents() > 0 ? now.plus(java.time.temporal.ChronoUnit.DAYS.getDuration().multipliedBy(30)) : null;
        subscriptions.upsertSubscription(userId, planId, expires, now);
    }

    public boolean canAccessModel(String userId, String minTier) {
        if (minTier == null || minTier.isBlank()) return true;
        PlanEntity plan = userPlan(userId);
        return plan != null && tierRank(plan.getModelTier()) >= tierRank(minTier);
    }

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

    private static PlanResponseDTO toResponse(PlanEntity plan) {
        return new PlanResponseDTO(
                plan.getId(),
                plan.getName(),
                plan.getPriceCents(),
                plan.getCreditsMonthly(),
                plan.getModelTier(),
                plan.getMaxConcurrentGen(),
                plan.isEnabled(),
                plan.getSortOrder(),
                plan.getEntitlements() == null ? java.util.Map.of() : plan.getEntitlements());
    }
}

package io.github.lnyocly.zhiying.infrastructure.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.SubscriptionRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.SubscriptionEntity;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.ISubscriptionDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.PlanPO;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.SubscriptionPO;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;

@Repository
public class SubscriptionRepositoryAdapter implements SubscriptionRepository {
    private final ISubscriptionDao dao;
    public SubscriptionRepositoryAdapter(ISubscriptionDao dao) { this.dao = dao; }
    public List<PlanEntity> listEnabledPlans() { return dao.listEnabledPlans().stream().map(SubscriptionRepositoryAdapter::toEntity).toList(); }
    public List<PlanEntity> listAllPlans() { return dao.listAllPlans().stream().map(SubscriptionRepositoryAdapter::toEntity).toList(); }
    public PlanEntity findPlanById(String id) { return toEntity(dao.findPlanById(id)); }
    public int upsertPlan(String id, String name, int priceCents, int creditsMonthly, String modelTier,
                          int maxConcurrentGen, boolean enabled, int sortOrder, Instant now) {
        return dao.upsertPlan(id, name, priceCents, creditsMonthly, modelTier, maxConcurrentGen, enabled, sortOrder, now);
    }
    public SubscriptionEntity findUserSubscription(String userId) { return toEntity(dao.findUserSubscription(userId)); }
    public int upsertSubscription(String userId, String planId, Instant expiresAt, Instant now) {
        return dao.upsertSubscription(userId, planId, expiresAt, now);
    }
    private static PlanEntity toEntity(PlanPO po) {
        if (po == null) return null;
        PlanEntity entity = new PlanEntity();
        entity.setId(po.getId()); entity.setName(po.getName()); entity.setPriceCents(po.getPriceCents()); entity.setCreditsMonthly(po.getCreditsMonthly());
        entity.setModelTier(po.getModelTier()); entity.setMaxConcurrentGen(po.getMaxConcurrentGen()); entity.setEnabled(po.isEnabled()); entity.setSortOrder(po.getSortOrder());
        return entity;
    }
    private static SubscriptionEntity toEntity(SubscriptionPO po) {
        if (po == null) return null;
        SubscriptionEntity entity = new SubscriptionEntity();
        entity.setUserId(po.getUserId()); entity.setPlanId(po.getPlanId()); entity.setStatus(po.getStatus()); entity.setStartedAt(po.getStartedAt()); entity.setExpiresAt(po.getExpiresAt());
        return entity;
    }
}

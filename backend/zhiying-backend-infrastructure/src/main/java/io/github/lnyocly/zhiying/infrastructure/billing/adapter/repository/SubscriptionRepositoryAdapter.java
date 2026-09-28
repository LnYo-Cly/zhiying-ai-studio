package io.github.lnyocly.zhiying.infrastructure.billing.adapter.repository;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.SubscriptionRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.SubscriptionEntity;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.ISubscriptionDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.PlanPO;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.SubscriptionPO;
import org.springframework.stereotype.Repository;
import java.time.Instant;
import java.util.List;
import java.util.Map;

@Repository
public class SubscriptionRepositoryAdapter implements SubscriptionRepository {
    private static final TypeReference<Map<String, Boolean>> ENTITLEMENTS = new TypeReference<>() {
    };

    private final ISubscriptionDao dao;
    private final ObjectMapper objectMapper;

    public SubscriptionRepositoryAdapter(ISubscriptionDao dao, ObjectMapper objectMapper) {
        this.dao = dao;
        this.objectMapper = objectMapper;
    }

    public List<PlanEntity> listEnabledPlans() { return dao.listEnabledPlans().stream().map(this::toEntity).toList(); }
    public List<PlanEntity> listAllPlans() { return dao.listAllPlans().stream().map(this::toEntity).toList(); }
    public PlanEntity findPlanById(String id) { return toEntity(dao.findPlanById(id)); }
    public int upsertPlan(String id, String name, int priceCents, int creditsMonthly, String modelTier,
                          int maxConcurrentGen, boolean enabled, int sortOrder,
                          Map<String, Boolean> entitlements, Instant now) {
        return dao.upsertPlan(id, name, priceCents, creditsMonthly, modelTier, maxConcurrentGen, enabled,
                sortOrder, writeEntitlements(entitlements), now);
    }
    public SubscriptionEntity findUserSubscription(String userId) { return toEntity(dao.findUserSubscription(userId)); }
    public int upsertSubscription(String userId, String planId, Instant expiresAt, Instant now) {
        return dao.upsertSubscription(userId, planId, expiresAt, now);
    }
    private PlanEntity toEntity(PlanPO po) {
        if (po == null) return null;
        PlanEntity entity = new PlanEntity();
        entity.setId(po.getId()); entity.setName(po.getName()); entity.setPriceCents(po.getPriceCents()); entity.setCreditsMonthly(po.getCreditsMonthly());
        entity.setModelTier(po.getModelTier()); entity.setMaxConcurrentGen(po.getMaxConcurrentGen()); entity.setEnabled(po.isEnabled()); entity.setSortOrder(po.getSortOrder());
        entity.setEntitlements(parseEntitlements(po.getEntitlementsJson()));
        return entity;
    }
    private Map<String, Boolean> parseEntitlements(String entitlementsJson) {
        try {
            Map<String, Boolean> parsed = objectMapper.readValue(
                    entitlementsJson == null || entitlementsJson.isBlank() ? "{}" : entitlementsJson,
                    ENTITLEMENTS);
            return parsed == null ? Map.of() : parsed;
        } catch (Exception exception) {
            throw new IllegalStateException("套餐功能开关数据损坏", exception);
        }
    }
    private String writeEntitlements(Map<String, Boolean> entitlements) {
        try {
            return objectMapper.writeValueAsString(entitlements == null ? Map.of() : entitlements);
        } catch (Exception exception) {
            throw new IllegalStateException("无法序列化套餐功能开关", exception);
        }
    }
    private static SubscriptionEntity toEntity(SubscriptionPO po) {
        if (po == null) return null;
        SubscriptionEntity entity = new SubscriptionEntity();
        entity.setUserId(po.getUserId()); entity.setPlanId(po.getPlanId()); entity.setStatus(po.getStatus()); entity.setStartedAt(po.getStartedAt()); entity.setExpiresAt(po.getExpiresAt());
        return entity;
    }
}

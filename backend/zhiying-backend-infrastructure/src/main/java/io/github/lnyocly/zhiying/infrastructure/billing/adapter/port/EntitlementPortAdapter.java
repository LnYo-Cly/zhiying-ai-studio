package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.adapter.port.EntitlementPort;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.SubscriptionRepository;
import io.github.lnyocly.zhiying.domain.billing.model.EntitlementFlag;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import org.springframework.stereotype.Component;

/**
 * DB-backed entitlement read port：{@code SubscriptionRepository.effectivePlan}
 * 解析生效套餐（active 订阅 → plan → free 兜底），再按 {@code PlanEntity.isEntitled}
 * 判旗标——与 Case 层 {@code IEntitlementCase.requireEntitlement} 同一判据。
 * 消费侧消费者（provider resolver / BYOK 覆盖集）经此口读取，不复制解析规则。
 */
@Component
public class EntitlementPortAdapter implements EntitlementPort {

    private final SubscriptionRepository subscriptions;

    public EntitlementPortAdapter(SubscriptionRepository subscriptions) {
        this.subscriptions = subscriptions;
    }

    @Override
    public boolean hasEntitlement(String userId, EntitlementFlag flag) {
        if (userId == null || userId.isBlank() || flag == null) return false;
        PlanEntity plan = subscriptions.effectivePlan(userId);
        return plan != null && plan.isEntitled(flag);
    }
}

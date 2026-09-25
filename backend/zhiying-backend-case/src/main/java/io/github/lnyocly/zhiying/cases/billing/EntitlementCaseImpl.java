package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.EntitlementsResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.model.EntitlementFlag;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * plan→feature resolver：复用 SubscriptionCaseImpl.userPlan 的
 * 「有效订阅 → 套餐 → free 兜底」解析，只读 plan.entitlements jsonb。
 * 推广期语义（dec_61749EF5）：V58 已把全部现存 plan 三旗标置 true；
 * 本类不做默认放行——缺键恒判未开放，「全开」来自数据而非代码特例。
 */
@Service
public class EntitlementCaseImpl implements IEntitlementCase {

    private final ISubscriptionCase subscriptionCase;
    private final CurrentUserPort currentUser;

    public EntitlementCaseImpl(ISubscriptionCase subscriptionCase, CurrentUserPort currentUser) {
        this.subscriptionCase = subscriptionCase;
        this.currentUser = currentUser;
    }

    @Override
    public EntitlementsResponseDTO resolveEntitlements() {
        return new EntitlementsResponseDTO(resolveEntitlements(currentUser.userId()));
    }

    @Override
    public Map<String, Boolean> resolveEntitlements(String userId) {
        PlanEntity plan = subscriptionCase.userPlan(userId);
        Map<String, Boolean> stored = plan == null ? null : plan.getEntitlements();
        Map<String, Boolean> flags = new LinkedHashMap<>();
        for (EntitlementFlag flag : EntitlementFlag.values()) {
            flags.put(flag.key(), stored != null && Boolean.TRUE.equals(stored.get(flag.key())));
        }
        // plan jsonb 里的未知键透传：后端旧版本部署 + 新旗标先入库时前端仍可读到真值。
        if (stored != null) {
            stored.forEach(flags::putIfAbsent);
        }
        return Collections.unmodifiableMap(flags);
    }

    @Override
    public void requireEntitlement(String userId, EntitlementFlag flag) {
        if (!Boolean.TRUE.equals(resolveEntitlements(userId).get(flag.key()))) {
            throw new ApiProblem(HttpStatus.FORBIDDEN, ENTITLEMENT_DENIED,
                    "当前套餐未开放「" + flag.label() + "」，升级套餐后可用", false);
        }
    }
}

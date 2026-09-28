package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.EntitlementsResponseDTO;
import io.github.lnyocly.zhiying.domain.billing.model.EntitlementFlag;

import java.util.Map;

/**
 * plan→feature 门（契约 entitlements-v1）：按用户生效套餐解析旗标。
 * 各触发/用例面只做 {@link #requireEntitlement} 单点校验，拒绝统一
 * ApiProblem(403, entitlement_denied)，不散落硬编码 403 文案。
 */
public interface IEntitlementCase {

    String ENTITLEMENT_DENIED = "entitlement_denied";

    /** 当前登录用户旗标（GET /api/v1/me/entitlements）。 */
    EntitlementsResponseDTO resolveEntitlements();

    /** 指定用户旗标：已知旗标补齐布尔（缺键=false），plan jsonb 未知键透传。 */
    Map<String, Boolean> resolveEntitlements(String userId);

    /** 旗标未开放 → ApiProblem(403, entitlement_denied)。 */
    void requireEntitlement(String userId, EntitlementFlag flag);
}

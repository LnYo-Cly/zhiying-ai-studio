package io.github.lnyocly.zhiying.domain.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.model.EntitlementFlag;

/**
 * plan→feature 门旗标查询口（entitlements-v1）。
 * 供基础设施层在无法触达 Case 层 {@code IEntitlementCase} 的位置做消费侧门禁判定；
 * 判据与 {@code entitlement_denied} 同源：生效套餐 entitlements jsonb 中显式
 * {@code true} 放行，缺键/非 true/套餐缺失一律未开放（fail-closed）。
 */
public interface EntitlementPort {

    /** 指定用户的某旗标是否开放。userId 为空/flag 为空恒 false。 */
    boolean hasEntitlement(String userId, EntitlementFlag flag);
}

package io.github.lnyocly.zhiying.api.billing.dto;

import java.util.Map;

public record PlanResponseDTO(
        String id,
        String name,
        int priceCents,
        int creditsMonthly,
        String modelTier,
        int maxConcurrentGen,
        boolean enabled,
        int sortOrder,
        /** plan→feature 门（entitlements-v1）：jsonb 旗标映射，键见 EntitlementFlag。 */
        Map<String, Boolean> entitlements
) {
}

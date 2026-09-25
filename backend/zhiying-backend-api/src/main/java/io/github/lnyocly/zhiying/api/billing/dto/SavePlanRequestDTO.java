package io.github.lnyocly.zhiying.api.billing.dto;

import java.util.Map;

public record SavePlanRequestDTO(
        String id,
        String name,
        int priceCents,
        int creditsMonthly,
        String modelTier,
        int maxConcurrentGen,
        boolean enabled,
        int sortOrder,
        /** 全量旗标映射；传 null 表示不改动已有行的 entitlements（新建则落成空集）。 */
        Map<String, Boolean> entitlements
) {
}

package io.github.lnyocly.zhiying.api.billing.dto;

public record SavePlanRequestDTO(
        String id,
        String name,
        int priceCents,
        int creditsMonthly,
        String modelTier,
        int maxConcurrentGen,
        boolean enabled,
        int sortOrder
) {
}

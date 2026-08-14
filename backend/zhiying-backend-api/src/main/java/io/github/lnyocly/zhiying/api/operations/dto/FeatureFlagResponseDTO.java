package io.github.lnyocly.zhiying.api.operations.dto;

import java.time.Instant;

public record FeatureFlagResponseDTO(
        String key,
        boolean enabled,
        boolean hasDbOverride,
        boolean envDefault,
        String updatedBy,
        Instant updatedAt
) {
}

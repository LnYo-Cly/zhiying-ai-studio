package io.github.lnyocly.zhiying.api.operations.dto;

public record SaveFeatureFlagRequestDTO(
        String key,
        Boolean enabled
) {
}

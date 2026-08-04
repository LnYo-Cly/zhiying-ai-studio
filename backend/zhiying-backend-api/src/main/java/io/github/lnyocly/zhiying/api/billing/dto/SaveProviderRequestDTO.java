package io.github.lnyocly.zhiying.api.billing.dto;

public record SaveProviderRequestDTO(
        String id,
        String displayName,
        String baseUrl,
        String apiKey,
        Boolean enabled,
        Integer sortOrder
) {
}

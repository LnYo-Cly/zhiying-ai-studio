package io.github.lnyocly.zhiying.api.billing.dto;

public record SaveProviderRequestDTO(
        String id,
        String platformCode,
        String displayName,
        String baseUrl,
        String apiKey,
        String credentialName,
        String credentialPurpose,
        Boolean enabled,
        Integer sortOrder
) {
}

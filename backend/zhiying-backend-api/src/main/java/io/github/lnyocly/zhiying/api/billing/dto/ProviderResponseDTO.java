package io.github.lnyocly.zhiying.api.billing.dto;

/** Safe Admin representation. Provider credentials never leave the server. */
public record ProviderResponseDTO(
        String id,
        String displayName,
        String baseUrl,
        boolean apiKeyConfigured,
        boolean enabled,
        int sortOrder
) {
}

package io.github.lnyocly.zhiying.api.billing.dto;

/** Safe Admin representation. Provider credentials never leave the server. */
public record ProviderResponseDTO(
        String id,
        String platformCode,
        String displayName,
        String baseUrl,
        boolean apiKeyConfigured,
        int credentialCount,
        boolean enabled,
        int sortOrder
) {
    public ProviderResponseDTO(String id, String displayName, String baseUrl,
                               boolean apiKeyConfigured, boolean enabled, int sortOrder) {
        this(id, id, displayName, baseUrl, apiKeyConfigured, apiKeyConfigured ? 1 : 0, enabled, sortOrder);
    }
}

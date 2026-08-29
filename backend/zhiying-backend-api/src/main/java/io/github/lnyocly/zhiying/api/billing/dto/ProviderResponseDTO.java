package io.github.lnyocly.zhiying.api.billing.dto;

/** Safe Admin representation. Provider credentials never leave the server. */
public record ProviderResponseDTO(
        String id,
        String platformCode,
        String displayName,
        String baseUrl,
        String channelName,
        boolean apiKeyConfigured,
        int credentialCount,
        boolean enabled,
        int sortOrder
) {
    public ProviderResponseDTO(String id, String platformCode, String displayName, String baseUrl,
                               boolean apiKeyConfigured, int credentialCount, boolean enabled, int sortOrder) {
        this(id, platformCode, displayName, baseUrl, id, apiKeyConfigured, credentialCount, enabled, sortOrder);
    }

    public ProviderResponseDTO(String id, String displayName, String baseUrl,
                               boolean apiKeyConfigured, boolean enabled, int sortOrder) {
        this(id, id, displayName, baseUrl, id, apiKeyConfigured, apiKeyConfigured ? 1 : 0, enabled, sortOrder);
    }
}

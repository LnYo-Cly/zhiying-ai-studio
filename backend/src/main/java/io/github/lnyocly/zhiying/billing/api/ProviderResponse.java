package io.github.lnyocly.zhiying.billing.api;

import io.github.lnyocly.zhiying.billing.persistence.ProviderRow;

/** Safe Admin representation. Provider credentials never leave the server. */
public record ProviderResponse(
        String id,
        String displayName,
        String baseUrl,
        boolean apiKeyConfigured,
        boolean enabled,
        int sortOrder
) {
    static ProviderResponse from(ProviderRow row) {
        return new ProviderResponse(
                row.getId(),
                row.getDisplayName(),
                row.getBaseUrl(),
                row.getApiKeyCipher() != null && !row.getApiKeyCipher().isBlank(),
                row.isEnabled(),
                row.getSortOrder()
        );
    }
}

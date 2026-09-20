package io.github.lnyocly.zhiying.api.billing.dto;

public record TestProviderCredentialRequestDTO(
        /** Plaintext key to probe; blank falls back to the stored credential secret. */
        String apiKey,
        /** Optional endpoint override; blank falls back to credential then channel base_url. */
        String baseUrl
) {
}

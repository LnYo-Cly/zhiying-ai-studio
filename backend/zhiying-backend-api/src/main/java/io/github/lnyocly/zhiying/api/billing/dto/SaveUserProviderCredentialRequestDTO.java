package io.github.lnyocly.zhiying.api.billing.dto;

public record SaveUserProviderCredentialRequestDTO(
        String platformCode,
        /** Plaintext key on write only; never echoed back. Blank keeps the stored secret on update. */
        String apiKey,
        /** Optional endpoint override; blank falls back to the channel base_url. */
        String baseUrl,
        Boolean enabled
) {
}

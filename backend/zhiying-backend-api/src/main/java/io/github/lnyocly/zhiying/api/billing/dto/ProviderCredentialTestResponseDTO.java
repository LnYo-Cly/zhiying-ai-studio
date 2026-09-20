package io.github.lnyocly.zhiying.api.billing.dto;

public record ProviderCredentialTestResponseDTO(
        /** ok | invalid_key | unreachable | unsupported | error */
        String status,
        String message,
        long latencyMs
) {
}

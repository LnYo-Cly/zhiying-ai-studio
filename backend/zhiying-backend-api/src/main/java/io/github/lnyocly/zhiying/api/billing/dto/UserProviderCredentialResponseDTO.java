package io.github.lnyocly.zhiying.api.billing.dto;

import java.time.Instant;

/** Joined view: every enabled platform plus the caller's credential state. No secret material. */
public record UserProviderCredentialResponseDTO(
        String platformCode,
        String platformName,
        boolean configured,
        boolean enabled,
        String baseUrl,
        String secretLast4,
        Instant updatedAt
) {
}

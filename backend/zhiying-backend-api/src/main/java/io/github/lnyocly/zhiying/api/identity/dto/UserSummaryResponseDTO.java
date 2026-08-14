package io.github.lnyocly.zhiying.api.identity.dto;

import java.time.Instant;

/** Admin-facing user row for the console user list. Omits credentials and normalized email. */
public record UserSummaryResponseDTO(
        String id,
        String email,
        String displayName,
        String role,
        String status,
        Instant createdAt
) {
}

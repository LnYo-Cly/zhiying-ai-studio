package io.github.lnyocly.zhiying.api.operations.dto;

import java.time.Instant;

public record AuditLogResponseDTO(
        String id,
        String actorUserId,
        String action,
        String target,
        String result,
        String requestId,
        String metadata,
        Instant createdAt
) {
}

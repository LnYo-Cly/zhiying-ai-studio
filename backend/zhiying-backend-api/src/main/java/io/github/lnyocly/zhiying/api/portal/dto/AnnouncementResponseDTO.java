package io.github.lnyocly.zhiying.api.portal.dto;

import java.time.Instant;

/** Admin representation of a portal announcement. Field names are a stable contract with the web client. */
public record AnnouncementResponseDTO(
        String id,
        String label,
        String body,
        String actionType,
        String actionRef,
        String expiresAt,
        boolean dismissible,
        boolean enabled,
        int sortOrder,
        Instant createdAt,
        Instant updatedAt
) {
}

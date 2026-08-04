package io.github.lnyocly.zhiying.api.studio.dto;

import java.time.Instant;

public record ProjectResponseDTO(
        String schemaVersion,
        String projectId,
        String title,
        String description,
        String status,
        Instant createdAt,
        Instant updatedAt
) {
}

package io.github.lnyocly.zhiying.project.api;

import java.time.Instant;

public record ProjectResponse(
        String schemaVersion,
        String projectId,
        String title,
        String description,
        String status,
        Instant createdAt,
        Instant updatedAt
) {
}

package io.github.lnyocly.zhiying.api.portal.dto;

import java.time.Instant;

public record AdminPublicationResponseDTO(
        String id,
        String ownerUserId,
        String projectId,
        String workType,
        String title,
        String description,
        String videoAssetId,
        String coverAssetId,
        String processVisibility,
        Integer tipMinimumCredits,
        String status,
        String workId,
        String rejectionCode,
        String rejectionMessage,
        String authorDisplayName,
        Instant publishedAt,
        Instant createdAt,
        Instant updatedAt
) {
}

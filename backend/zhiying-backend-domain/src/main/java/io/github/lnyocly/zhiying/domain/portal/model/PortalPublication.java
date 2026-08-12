package io.github.lnyocly.zhiying.domain.portal.model;

import java.time.Instant;

public record PortalPublication(
        String id,
        String ownerUserId,
        String projectId,
        String categoryId,
        String workType,
        String title,
        String description,
        String videoAssetId,
        String coverAssetId,
        String processVisibility,
        Integer tipMinimumCredits,
        String clientRequestId,
        String requestFingerprint,
        String status,
        String workId,
        String rejectionCode,
        String rejectionMessage,
        String authorDisplayName,
        String authorAvatarAssetId,
        long views,
        long likes,
        long processCount,
        Instant publishedAt,
        Instant createdAt,
        Instant updatedAt
) {
    public boolean processAvailable() {
        return !"private".equals(processVisibility);
    }
}

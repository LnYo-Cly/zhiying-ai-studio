package io.github.lnyocly.zhiying.domain.portal.adapter.repository;

import io.github.lnyocly.zhiying.domain.portal.model.PortalContent;
import io.github.lnyocly.zhiying.domain.portal.model.PortalPublication;

import java.time.Instant;
import java.util.List;

public interface PortalRepository {
    PortalContent loadContent(Instant now);

    List<PortalPublication> listPublished(
            String categoryId,
            String query,
            Instant beforePublishedAt,
            String beforeId,
            int limit
    );

    PortalPublication findByOwnerAndRequestId(String ownerUserId, String clientRequestId);

    int insertPublication(PortalPublication publication);

    List<PortalPublication> listForAdmin(String status, int limit);

    PortalPublication findPublicationById(String id);

    /** Optimistic update: only rows currently in expectedStatus are mutated. */
    int updatePublicationReview(
            String id,
            String expectedStatus,
            String nextStatus,
            String workId,
            String rejectionCode,
            String rejectionMessage,
            Instant publishedAt,
            Instant updatedAt
    );

    default boolean isPublicAsset(String assetId) {
        return false;
    }
}

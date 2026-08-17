package io.github.lnyocly.zhiying.cases.portal;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.portal.dto.AdminPublicationResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.ReviewPublicationRequestDTO;
import io.github.lnyocly.zhiying.domain.portal.adapter.repository.PortalRepository;
import io.github.lnyocly.zhiying.domain.portal.model.PortalContent;
import io.github.lnyocly.zhiying.domain.portal.model.PortalPublication;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PortalPublicationAdminCaseTest {
    private final InMemoryPortal portal = new InMemoryPortal();
    private PortalPublicationAdminCaseImpl service;

    @BeforeEach
    void setUp() {
        portal.values.clear();
        service = new PortalPublicationAdminCaseImpl(portal);
    }

    @Test
    void listFiltersByStatusAndClampsLimit() {
        portal.values.add(pub("pub_a", "reviewing"));
        portal.values.add(pub("pub_b", "published"));
        portal.values.add(pub("pub_c", "reviewing"));

        List<AdminPublicationResponseDTO> reviewing = service.list("reviewing", 1);
        assertEquals(1, reviewing.size());
        assertEquals("reviewing", reviewing.get(0).status());

        assertEquals(3, service.list(null, 0).size()); // limit<=0 → 50
        assertThrows(ApiProblem.class, () -> service.list("bogus", 10));
    }

    @Test
    void approveMovesReviewingToPublishedAndAssignsWorkId() {
        portal.values.add(pub("pub_ok", "reviewing"));

        AdminPublicationResponseDTO saved = service.review(
                "pub_ok", new ReviewPublicationRequestDTO("approve", null, null));

        assertEquals("published", saved.status());
        assertNotNull(saved.workId());
        assertTrue(saved.workId().startsWith("work_"));
        assertNotNull(saved.publishedAt());
        assertNull(saved.rejectionMessage());
    }

    @Test
    void rejectRequiresMessageAndWritesRejection() {
        portal.values.add(pub("pub_bad", "queued"));

        ApiProblem missing = assertThrows(ApiProblem.class, () ->
                service.review("pub_bad", new ReviewPublicationRequestDTO("reject", null, "  ")));
        assertEquals("REJECTION_MESSAGE_REQUIRED", missing.code());

        AdminPublicationResponseDTO saved = service.review(
                "pub_bad", new ReviewPublicationRequestDTO("reject", null, "封面不合规"));

        assertEquals("rejected", saved.status());
        assertEquals("admin_rejected", saved.rejectionCode());
        assertEquals("封面不合规", saved.rejectionMessage());
        assertNull(saved.publishedAt());
    }

    @Test
    void reviewRejectsNonReviewableAndMissing() {
        portal.values.add(pub("pub_done", "published"));

        ApiProblem notFound = assertThrows(ApiProblem.class, () ->
                service.review("missing", new ReviewPublicationRequestDTO("approve", null, null)));
        assertEquals("PUBLICATION_NOT_FOUND", notFound.code());

        ApiProblem conflict = assertThrows(ApiProblem.class, () ->
                service.review("pub_done", new ReviewPublicationRequestDTO("approve", null, null)));
        assertEquals("NOT_REVIEWABLE", conflict.code());
    }

    private static PortalPublication pub(String id, String status) {
        Instant now = Instant.parse("2026-08-17T00:00:00Z");
        return new PortalPublication(
                id, "usr_owner", "prj_1", null, "short-film", "测试作品", "desc",
                "ast_video", "ast_cover", "public", 0,
                "req_" + id, "fp_" + id, status, null, null, null, "作者", null,
                0, 0, 0, null, now, now);
    }

    private static final class InMemoryPortal implements PortalRepository {
        final List<PortalPublication> values = new ArrayList<>();

        @Override
        public PortalContent loadContent(Instant now) {
            return new PortalContent(null, null, List.of(), List.of());
        }

        @Override
        public List<PortalPublication> listPublished(String categoryId, String query,
                                                     Instant beforePublishedAt, String beforeId, int limit) {
            return List.of();
        }

        @Override
        public PortalPublication findByOwnerAndRequestId(String ownerUserId, String clientRequestId) {
            return null;
        }

        @Override
        public int insertPublication(PortalPublication publication) {
            values.add(publication);
            return 1;
        }

        @Override
        public List<PortalPublication> listForAdmin(String status, int limit) {
            return values.stream()
                    .filter(v -> status == null || status.isBlank() || status.equals(v.status()))
                    .limit(limit)
                    .toList();
        }

        @Override
        public PortalPublication findPublicationById(String id) {
            return values.stream().filter(v -> id.equals(v.id())).findFirst().orElse(null);
        }

        @Override
        public int updatePublicationReview(String id, String expectedStatus, String nextStatus, String workId,
                                           String rejectionCode, String rejectionMessage,
                                           Instant publishedAt, Instant updatedAt) {
            for (int i = 0; i < values.size(); i++) {
                PortalPublication current = values.get(i);
                if (!id.equals(current.id()) || !expectedStatus.equals(current.status())) {
                    continue;
                }
                values.set(i, new PortalPublication(
                        current.id(), current.ownerUserId(), current.projectId(), current.categoryId(),
                        current.workType(), current.title(), current.description(), current.videoAssetId(),
                        current.coverAssetId(), current.processVisibility(), current.tipMinimumCredits(),
                        current.clientRequestId(), current.requestFingerprint(), nextStatus, workId,
                        rejectionCode, rejectionMessage, current.authorDisplayName(), current.authorAvatarAssetId(),
                        current.views(), current.likes(), current.processCount(), publishedAt,
                        current.createdAt(), updatedAt));
                return 1;
            }
            return 0;
        }
    }
}

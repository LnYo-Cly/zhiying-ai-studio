package io.github.lnyocly.zhiying.infrastructure.portal.adapter.repository;

import io.github.lnyocly.zhiying.domain.portal.adapter.repository.PortalRepository;
import io.github.lnyocly.zhiying.domain.portal.model.PortalContent;
import io.github.lnyocly.zhiying.domain.portal.model.PortalPublication;
import io.github.lnyocly.zhiying.infrastructure.portal.dao.IPortalDao;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.sql.Timestamp;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Repository
public class PortalRepositoryAdapter implements PortalRepository {
    private final IPortalDao dao;

    public PortalRepositoryAdapter(IPortalDao dao) {
        this.dao = dao;
    }

    @Override
    public PortalContent loadContent(Instant now) {
        Map<String, Object> campaignRow = dao.loadCampaign(now);
        return new PortalContent(
                mapAnnouncement(dao.loadAnnouncement(now)),
                campaignRow == null ? null : mapCampaign(campaignRow, dao.listCampaignSlides(string(campaignRow, "id"))),
                dao.listBanners().stream().map(PortalRepositoryAdapter::mapBanner).toList(),
                dao.listCategories().stream().map(PortalRepositoryAdapter::mapCategory).toList()
        );
    }

    @Override
    public List<PortalPublication> listPublished(String categoryId, String query,
                                                 Instant beforePublishedAt, String beforeId, int limit) {
        return dao.listPublished(categoryId, query, beforePublishedAt, beforeId, limit).stream()
                .map(PortalRepositoryAdapter::mapPublication).toList();
    }

    @Override
    public PortalPublication findByOwnerAndRequestId(String ownerUserId, String clientRequestId) {
        return Optional.ofNullable(dao.findByOwnerAndRequestId(ownerUserId, clientRequestId))
                .map(PortalRepositoryAdapter::mapPublication).orElse(null);
    }

    @Override
    public int insertPublication(PortalPublication publication) {
        return dao.insertPublication(publication);
    }

    @Override
    public List<PortalPublication> listForAdmin(String status, int limit) {
        return dao.listForAdmin(status, limit).stream()
                .map(PortalRepositoryAdapter::mapPublication).toList();
    }

    @Override
    public PortalPublication findPublicationById(String id) {
        return Optional.ofNullable(dao.findPublicationById(id))
                .map(PortalRepositoryAdapter::mapPublication).orElse(null);
    }

    @Override
    public int updatePublicationReview(String id, String expectedStatus, String nextStatus, String workId,
                                       String rejectionCode, String rejectionMessage,
                                       Instant publishedAt, Instant updatedAt) {
        return dao.updatePublicationReview(id, expectedStatus, nextStatus, workId,
                rejectionCode, rejectionMessage, publishedAt, updatedAt);
    }

    @Override
    public boolean isPublicAsset(String assetId) {
        return assetId != null && !assetId.isBlank() && dao.isPublicAsset(assetId);
    }

    private static PortalContent.Announcement mapAnnouncement(Map<String, Object> row) {
        if (row == null) return null;
        return new PortalContent.Announcement(string(row, "id"), string(row, "label"), string(row, "body"),
                action(row), instant(row, "expiresAt"), bool(row, "dismissible"));
    }

    private static PortalContent.Campaign mapCampaign(Map<String, Object> row, List<Map<String, Object>> slides) {
        return new PortalContent.Campaign(string(row, "id"), string(row, "title"), string(row, "description"),
                slides.stream().map(PortalRepositoryAdapter::mapSlide).toList(), bool(row, "dismissible"), instant(row, "expiresAt"));
    }

    private static PortalContent.CampaignSlide mapSlide(Map<String, Object> row) {
        return new PortalContent.CampaignSlide(string(row, "id"), string(row, "title"), string(row, "description"),
                string(row, "imageAssetId"), string(row, "videoAssetId"), action(row), integer(row, "sortOrder"));
    }

    private static PortalContent.Banner mapBanner(Map<String, Object> row) {
        return new PortalContent.Banner(string(row, "id"), string(row, "title"), string(row, "imageAssetId"),
                string(row, "videoAssetId"), action(row), integer(row, "sortOrder"), bool(row, "enabled"));
    }

    private static PortalContent.Category mapCategory(Map<String, Object> row) {
        return new PortalContent.Category(string(row, "id"), string(row, "label"), integer(row, "sortOrder"));
    }

    private static PortalContent.Action action(Map<String, Object> row) {
        String type = string(row, "actionType");
        String ref = string(row, "actionRef");
        return type == null || ref == null ? null : new PortalContent.Action(type, ref);
    }

    private static PortalPublication mapPublication(Map<String, Object> row) {
        return new PortalPublication(string(row, "id"), string(row, "ownerUserId"), string(row, "projectId"),
                string(row, "categoryId"), string(row, "workType"), string(row, "title"), string(row, "description"),
                string(row, "videoAssetId"), string(row, "coverAssetId"), string(row, "processVisibility"),
                integerOrNull(row, "tipMinimumCredits"), string(row, "clientRequestId"), string(row, "requestFingerprint"),
                string(row, "status"), string(row, "workId"), string(row, "rejectionCode"), string(row, "rejectionMessage"),
                string(row, "authorDisplayName"), string(row, "authorAvatarAssetId"), longValue(row, "views"),
                longValue(row, "likes"), longValue(row, "processCount"), instant(row, "publishedAt"),
                instant(row, "createdAt"), instant(row, "updatedAt"));
    }

    private static String string(Map<String, Object> row, String key) {
        Object value = row.get(key);
        return value == null ? null : value.toString();
    }

    private static boolean bool(Map<String, Object> row, String key) {
        Object value = row.get(key);
        return value instanceof Boolean ? (Boolean) value : Boolean.parseBoolean(String.valueOf(value));
    }

    private static int integer(Map<String, Object> row, String key) {
        Object value = row.get(key);
        return value instanceof Number ? ((Number) value).intValue() : 0;
    }

    private static Integer integerOrNull(Map<String, Object> row, String key) {
        Object value = row.get(key);
        return value instanceof Number ? ((Number) value).intValue() : null;
    }

    private static long longValue(Map<String, Object> row, String key) {
        Object value = row.get(key);
        return value instanceof Number ? ((Number) value).longValue() : 0L;
    }

    private static Instant instant(Map<String, Object> row, String key) {
        Object value = row.get(key);
        if (value instanceof Instant instant) return instant;
        if (value instanceof OffsetDateTime offsetDateTime) return offsetDateTime.toInstant();
        if (value instanceof Timestamp timestamp) return timestamp.toInstant();
        return null;
    }
}

package io.github.lnyocly.zhiying.api.portal.dto;

import java.time.Instant;
import java.util.List;

public record PortalOverviewResponseDTO(
        String schemaVersion,
        AuthResponseDTO auth,
        AnnouncementResponseDTO announcement,
        EntryCampaignResponseDTO entryCampaign,
        List<BannerResponseDTO> banners,
        List<SkillResponseDTO> skills,
        List<CategoryResponseDTO> categories,
        List<RecentProjectResponseDTO> recentProjects,
        CursorPageResponseDTO<WorkCardResponseDTO> works,
        ComposerResponseDTO composer
) {
    public PortalOverviewResponseDTO {
        banners = copy(banners);
        skills = copy(skills);
        categories = copy(categories);
        recentProjects = copy(recentProjects);
    }

    private static <T> List<T> copy(List<T> values) {
        return values == null ? List.of() : List.copyOf(values);
    }

    public record AuthResponseDTO(boolean authenticated, boolean loginRequired) {
    }

    public record AnnouncementResponseDTO(
            String id,
            String label,
            String body,
            ActionResponseDTO action,
            Instant expiresAt,
            boolean dismissible
    ) {
    }

    public record EntryCampaignResponseDTO(
            String id,
            String title,
            String description,
            List<EntryCampaignSlideResponseDTO> slides,
            boolean dismissible,
            Instant expiresAt
    ) {
        public EntryCampaignResponseDTO {
            slides = slides == null ? List.of() : List.copyOf(slides);
        }
    }

    public record EntryCampaignSlideResponseDTO(
            String id,
            String title,
            String description,
            String imageAssetId,
            String videoAssetId,
            ActionResponseDTO action,
            int sortOrder
    ) {
    }

    public record BannerResponseDTO(
            String id,
            String title,
            String imageAssetId,
            String videoAssetId,
            ActionResponseDTO action,
            int sortOrder,
            boolean enabled
    ) {
    }

    public record SkillResponseDTO(
            String id,
            String name,
            String iconAssetId,
            String description,
            String category,
            Integer priceCredits,
            boolean available
    ) {
    }

    public record CategoryResponseDTO(String id, String label, int sortOrder) {
    }

    public record WorkCardResponseDTO(
            String id,
            String projectId,
            String title,
            String coverAssetId,
            String workType,
            String authorDisplayName,
            String authorAvatarAssetId,
            MetricsResponseDTO metrics,
            boolean processAvailable,
            Instant publishedAt
    ) {
    }

    public record MetricsResponseDTO(Long views, Long likes, Long processCount) {
    }

    public record RecentProjectResponseDTO(
            String id,
            String name,
            String coverAssetId,
            String modelLabel,
            Instant updatedAt,
            String status,
            String coverUrl
    ) {
        public RecentProjectResponseDTO(String id, String name, String coverAssetId, String modelLabel,
                                        Instant updatedAt, String status) {
            this(id, name, coverAssetId, modelLabel, updatedAt, status, null);
        }
    }

    public record ActionResponseDTO(String type, String ref) {
    }

    public record ComposerResponseDTO(boolean enabled, String placeholder, int maxLength) {
    }
}

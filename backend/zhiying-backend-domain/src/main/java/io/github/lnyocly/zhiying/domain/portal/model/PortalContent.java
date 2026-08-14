package io.github.lnyocly.zhiying.domain.portal.model;

import java.time.Instant;
import java.util.List;

public record PortalContent(
        Announcement announcement,
        Campaign campaign,
        List<Banner> banners,
        List<Category> categories
) {
    public PortalContent {
        banners = banners == null ? List.of() : List.copyOf(banners);
        categories = categories == null ? List.of() : List.copyOf(categories);
    }

    public record Action(String type, String ref) {
    }

    public record Announcement(
            String id,
            String label,
            String body,
            Action action,
            Instant expiresAt,
            boolean dismissible
    ) {
    }

    public record Campaign(
            String id,
            String title,
            String description,
            List<CampaignSlide> slides,
            boolean dismissible,
            Instant expiresAt
    ) {
        public Campaign {
            slides = slides == null ? List.of() : List.copyOf(slides);
        }
    }

    public record CampaignSlide(
            String id,
            String title,
            String description,
            String imageAssetId,
            String videoAssetId,
            Action action,
            int sortOrder
    ) {
    }

    public record Banner(
            String id,
            String title,
            String imageAssetId,
            String videoAssetId,
            Action action,
            int sortOrder,
            boolean enabled
    ) {
    }

    public record Category(String id, String label, int sortOrder) {
    }
}

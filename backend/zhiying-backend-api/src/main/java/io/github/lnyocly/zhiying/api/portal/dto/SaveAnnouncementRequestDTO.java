package io.github.lnyocly.zhiying.api.portal.dto;

/** Upsert body for an announcement. {@code id} selects insert-vs-update. */
public record SaveAnnouncementRequestDTO(
        String id,
        String label,
        String body,
        String actionType,
        String actionRef,
        String expiresAt,
        Boolean dismissible,
        Boolean enabled,
        Integer sortOrder
) {
}

package io.github.lnyocly.zhiying.api.portal.dto;

/** decision: approve | reject */
public record ReviewPublicationRequestDTO(
        String decision,
        String rejectionCode,
        String rejectionMessage
) {
}
